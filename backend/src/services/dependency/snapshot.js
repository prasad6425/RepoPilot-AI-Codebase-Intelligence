const mongoose = require('mongoose')
const RepoFile = require('../../models/RepoFile')
const {analyze} = require('./intelligence')
const Snapshot = mongoose.model('AnalysisSnapshot',new mongoose.Schema({
  repositoryId:{type:mongoose.Schema.Types.ObjectId,unique:true},
  version:String, graph:mongoose.Schema.Types.Mixed, overview:mongoose.Schema.Types.Mixed
}))
const building = new Map()
async function snapshot(repo) {
  const repositoryId=repo._id
  const version='4:'+repo.updatedAt.toISOString()
  const cached=await Snapshot.findOne({repositoryId,version}).lean()
  if(cached) return cached
  const key=repositoryId+version
  if(!building.has(key)) building.set(key,(async()=>{
    const files=await RepoFile.find({repositoryId}).select('filePath language content').lean()
    const graph=await analyze(files)
    return Snapshot.findOneAndUpdate({repositoryId},{$set:{graph,version},$unset:{overview:1}},{upsert:true,new:true}).lean()
  })().finally(()=>building.delete(key)))
  return building.get(key)
}
module.exports={snapshot,Snapshot}
