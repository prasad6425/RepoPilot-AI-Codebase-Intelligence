const CodeChunk = require('../../models/CodeChunk')
const { embedBatch } = require('./embeddingProvider')
const { resolveModelConfig } = require('./embeddingConfig')
const { sensitivePath, redact } = require('../../utils/sourceSafety')

function validVector(v, dimensions) {
  if (!Array.isArray(v) || v.length !== dimensions || !v.every(Number.isFinite)) return false
  const norm = v.reduce((sum, x) => sum + x*x, 0)
  return Number.isFinite(norm) && norm > 0
}

function providerIssue(err) {
  const status = err?.response?.status
  if (!process.env.OPENAI_API_KEY?.trim()) return 'Set OPENAI_API_KEY in backend/.env, restart the server and repair embeddings.'
  if (status === 401 || status === 403) return 'Embedding provider denied access. Check the API key and model permissions.'
  if (status === 429) return 'Embedding rate or quota limit reached. Check provider usage before retrying.'
  if (status === 400) return 'Embedding provider rejected the model or input.'
  return 'Embedding request failed. Check provider connectivity, model and response dimensions.'
}

async function health(repositoryId) {
  let config
  try {config=resolveModelConfig()}
  catch {return {ready:false,configured:false,reason:'Unsupported EMBEDDING_MODEL. Check backend/.env and restart.'}}
  const counts = { total: 0, embedded: 0, missing: 0, invalid: 0, excluded: 0 }
  const cursor = CodeChunk.find({ repositoryId }).select('filePath embedding embeddingModel').lean().cursor({batchSize:64})
  for await (const c of cursor) {
    counts.total++
    if (sensitivePath(c.filePath)) counts.excluded++
    else if (!c.embedding?.length) counts.missing++
    else if (c.embeddingModel !== config.name || !validVector(c.embedding,config.dimensions)) counts.invalid++
    else counts.embedded++
  }
  const configured = Boolean(process.env.OPENAI_API_KEY?.trim())
  return { ...counts, configured, model:config.name, dimensions:config.dimensions,
    ready:configured && counts.embedded > 0,
    reason:!configured ? providerIssue() : !counts.embedded ? 'No compatible vectors. Repair embeddings.' : null }
}

async function embedRepository(repositoryId, opts = {}) {
  const config = resolveModelConfig()
  const total = await CodeChunk.countDocuments({repositoryId})
  let embedded = 0
  let batch = []
  async function flush() {
    if (!batch.length) return
    let vectors
    try {
      vectors = await embedBatch(batch.map(c => redact(c.content).slice(0,7500)),config)
      if (vectors.length < batch.length || !vectors.every(v => validVector(v,config.dimensions))) throw Error('Invalid vector')
    } catch (err) {
      throw Object.assign(new Error('Embedding batch failed: ' + providerIssue(err)), {response:{status:err.response?.status}})
    }
    const result = await CodeChunk.bulkWrite(batch.map((c,i) => ({updateOne:{
      filter:{repositoryId,_id:c._id,contentHash:c.contentHash},
      update:{$set:{embedding:vectors[i],embeddingModel:config.name}}
    }})))
    embedded += result?.modifiedCount ?? batch.length
    await opts.onProgress?.(embedded,total)
    batch = []
  }
  const cursor = CodeChunk.find({repositoryId}).select('filePath content contentHash embedding embeddingModel').lean().cursor({batchSize:64})
  for await (const c of cursor) {
    if (sensitivePath(c.filePath) || (c.embeddingModel === config.name && validVector(c.embedding,config.dimensions))) continue
    batch.push(c)
    if (batch.length >= Math.min(32,config.maxBatch)) await flush()
  }
  await flush()
  return {embedded, skipped:total-embedded, modelName:config.name, dimensions:config.dimensions}
}
module.exports = { embedRepository, health, validVector, providerIssue }
