const mongoose=require('mongoose')
const {createHash}=require('crypto')
const RepoFile=require('../models/RepoFile')
const IndexJob=require('../models/IndexJob')
const Repository=require('../models/Repository')
const CodeChunk=require('../models/CodeChunk')
const {chunkAndPersistFile}=require('../services/chunker')
const {embedRepository,providerIssue}=require('../services/embedding/embeddingService')
const {importFromGithub}=require('../utils/githubImport')
const {sensitivePath}=require('../utils/sourceSafety')
const hash=text=>createHash('sha256').update(text).digest('hex')

function changes(existing,files) {
  const before=new Map(existing.map(f=>[f.filePath,f]))
  const added=[],modified=[],unchanged=[]
  for(const f of files) {
    const old=before.get(f.filePath)
    before.delete(f.filePath)
    if(!old) added.push(f)
    else if(hash(old.content)!==hash(f.content)) modified.push(f)
    else unchanged.push(f)
  }
  return {added,modified,unchanged,deleted:[...before.values()]}
}

async function sync(repo,jobId) {
  const repositoryId=repo._id
  const {files}=await importFromGithub(repo.githubUrl,true)
  const existing=await RepoFile.find({repositoryId}).lean()
  const diff=changes(existing,files)
  const replaced=new Set([...diff.modified,...diff.deleted].map(f=>f.filePath))
  const backups=existing.filter(f=>replaced.has(f.filePath)).map(f=>({jobId,file:f}))
  if(backups.length) await mongoose.connection.collection('syncbackups').insertMany(backups)
  for(const f of [...diff.added,...diff.modified]) {
    await RepoFile.updateOne({repositoryId,filePath:f.filePath},{$set:f},{upsert:true})
  }
  for(const f of diff.deleted) {
    await CodeChunk.deleteMany({repositoryId,fileId:f._id})
    await RepoFile.deleteOne({repositoryId,_id:f._id})
  }
  await IndexJob.findByIdAndUpdate(jobId,{added:diff.added.length,modified:diff.modified.length,deleted:diff.deleted.length})
  await Repository.findByIdAndUpdate(repositoryId,{fileCount:files.length,languages:[...new Set(files.map(f=>f.language))]})
}

async function startJob(repo,action) {
  if(!['repair','reindex','sync'].includes(action) || (action==='sync' && repo.source!=='github'))
    throw Object.assign(Error('Invalid indexing action'),{status:400})
  if(action==='repair' && repo.indexStatus==='failed') throw Object.assign(Error('Re-index stored files before repairing embeddings.'),{status:409})
  if(action==='repair' && !process.env.OPENAI_API_KEY?.trim()) throw Object.assign(Error(providerIssue()),{status:409})
  const filter={_id:repo._id,indexStatus:{$in:['completed','failed']}}
  if(['processing','queued'].includes(repo.indexStatus)) {
    if(repo.workerPid) {
      try {process.kill(repo.workerPid,0)}
      catch(err) {
        if(err.code==='ESRCH') Object.assign(filter,{indexStatus:repo.indexStatus,workerPid:repo.workerPid,updatedAt:repo.updatedAt})
      }
    }
    if(typeof filter.indexStatus==='string' && action==='repair') throw Object.assign(Error('Re-index or sync interrupted work first.'),{status:409})
  }
  const locked=await Repository.findOneAndUpdate(filter,{indexStatus:'queued',workerPid:process.pid})
  if(!locked) throw Object.assign(Error('Indexing already active'),{status:409})
  try {
    const job=await IndexJob.create({repositoryId:repo._id,action,status:'queued'})
    runIndexingJob(repo._id,job._id,action).catch(()=>console.error('Background job update failed'))
    return job
  } catch(err) {
    await Repository.findByIdAndUpdate(repo._id,{indexStatus:repo.indexStatus})
    throw err
  }
}

async function runIndexingJob(repositoryId,jobId,action='import') {
  const start=Date.now()
  const update=fields=>IndexJob.findByIdAndUpdate(jobId,fields)
  try {
    await update({status:'processing',startedAt:new Date()})
    const repo=await Repository.findByIdAndUpdate(repositoryId,{indexStatus:'processing',workerPid:process.pid})
    if(action==='sync') await sync(repo,jobId)
    if(action!=='repair') {
      const total=await RepoFile.countDocuments({repositoryId})
      await update({filesTotal:total, ...(action==='import'?{added:total}:{})})
      for await(const f of RepoFile.find({repositoryId}).lean().cursor({batchSize:16})) {
        const digest=hash(f.content)
        let reused=0
        if(!sensitivePath(f.filePath)) {
          if(f.indexedHash===digest && f.chunkCount===await CodeChunk.countDocuments({fileId:f._id})) reused=f.chunkCount
          else {
            const result=await chunkAndPersistFile({repositoryId,fileId:f._id,filePath:f.filePath,source:f.content})
            reused=result.reused
            await RepoFile.findByIdAndUpdate(f._id,{indexedHash:digest})
          }
        }
        await update({$inc:{filesProcessed:1,reused}})
      }
    }
    let issue
    try {
      const result=await embedRepository(repositoryId,{onProgress:done=>update({chunksEmbedded:done})})
      await update({embeddingModel:result.modelName})
    } catch(err) {
      issue=providerIssue(err)
    }
    const chunkCount=await CodeChunk.countDocuments({repositoryId})
    await update({status:'completed',issue,completedAt:new Date(),durationMs:Date.now()-start,chunksCreated:chunkCount})
    await Repository.findByIdAndUpdate(repositoryId,{indexStatus:'completed',chunkCount})
  } catch {
    await update({status:'failed',completedAt:new Date(),issue:'Index update failed. Retry the operation.',durationMs:Date.now()-start})
    await Repository.findByIdAndUpdate(repositoryId,{indexStatus:'failed'})
  }
}
module.exports={runIndexingJob,startJob,changes}
