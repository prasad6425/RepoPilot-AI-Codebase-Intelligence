const router=require('express').Router({mergeParams:true})
const {findOwnedRepo}=require('../controllers/repositoryController')
const {snapshot,Snapshot}=require('../services/dependency/snapshot')
const {impact}=require('../services/dependency/intelligence')
const {health}=require('../services/embedding/embeddingService')
const {askQuestion}=require('../services/chat/chatService')
const {startJob}=require('../jobs/indexingJob')
const IndexJob=require('../models/IndexJob')

function owned(handler) {
  return async(req,res,next)=>{
    try {
      const repo=await findOwnedRepo(req.params.id,req.user._id)
      if(repo.indexStatus!=='completed' && !['/health','/index'].includes(req.path))
        return res.status(409).json({message:'Wait for indexing to finish.'})
      const data=await handler(repo,req,res)
      res.json(data)
    } catch(err) {
      if(!err.isAxiosError && err.status>=400 && err.status<=599) res.status(err.status)
      next(err)
    }
  }
}
router.get('/health',owned(async repo=>{
  const last=await IndexJob.findOne({repositoryId:repo._id}).sort({createdAt:-1}).select('-errorMessage').lean()
  let interrupted=false
  if(repo.workerPid && ['processing','queued'].includes(repo.indexStatus)){
    try {process.kill(repo.workerPid,0)} catch(err){interrupted=err.code==='ESRCH'}
  }
  return {...await health(repo._id),status:repo.indexStatus,last,interrupted}
}))
router.post('/index',owned(async(repo,req,res)=>{
  const job=await startJob(repo,req.body.action)
  res.status(202)
  return job
}))
router.get('/graph',owned(async repo=>(await snapshot(repo)).graph))
router.get('/impact',owned(async(repo,req)=>{
  const depth=Number(req.query.depth || 4)
  if(!Number.isInteger(depth)||depth<1||depth>12) throw Object.assign(Error('Use depth 1 to 12'),{status:400})
  return impact((await snapshot(repo)).graph,req.query.target,depth)
}))

const tasks={
  overview:'Explain repository purpose, technologies, main modules, entry points, frontend and backend roles, data storage and execution flow.',
  architecture:'Document the architecture and interactions between services.',
  module:'Document responsibilities and dependencies of the selected module.',
  api:'Document observed API routes and consumers, including methods and paths.',
  onboarding:'Write an onboarding guide. Include only installation steps found in source documentation.',
  symbol:'Explain the selected definition, its arguments, behavior and references.',
  readme:'Draft a README in Markdown with purpose, usage and documented prerequisites.'
}
router.post('/documentation',owned(async(repo,req)=>{
  const {kind,target}=req.body
  if(!Object.hasOwn(tasks,kind)) throw Object.assign(Error('Unknown documentation type'),{status:400})
  const snap=await snapshot(repo)
  if(kind==='overview' && snap.overview) return snap.overview
  const node=snap.graph.nodes.find(n=>n.id===target)
  if(['module','symbol'].includes(kind) && !node?.filePath) throw Object.assign(Error('Choose a source file or definition'),{status:400})
  const focus=['module','symbol'].includes(kind)?node.filePath+' '+node.label:''
  const result=await askQuestion(tasks[kind]+' '+focus,repo._id,[],focus || 'README main app requirements package entry server')
  if(kind==='overview' && result.citations.length)
    await Snapshot.updateOne({_id:snap._id,version:snap.version},{$set:{overview:result}})
  return result
}))
module.exports={router,owned}
