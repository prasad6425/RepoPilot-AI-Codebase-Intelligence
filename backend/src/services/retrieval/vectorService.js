const CodeChunk = require('../../models/CodeChunk');
const { embedBatch } = require('../embedding/embeddingProvider');
const { resolveModelConfig } = require('../embedding/embeddingConfig');
const { validVector, providerIssue } = require('../embedding/embeddingService');
const { sensitivePath, redact } = require('../../utils/sourceSafety');
const { VECTOR_TOP_K: DEFAULT_TOP_K, MAX_CHUNKS, BATCH } = require('./retrievalConfig');

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return null;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return null;
    dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2;
  }
  const similarity = dot / (Math.sqrt(aa)*Math.sqrt(bb))
  return Number.isFinite(similarity) && Number.isFinite(aa) && Number.isFinite(bb) ? similarity : null
}

async function vectorSearch(query, repositoryId, opts = {}) {
  const topK = opts.topK ?? DEFAULT_TOP_K;
  let config
  try { config=resolveModelConfig() }
  catch { throw Object.assign(Error('Unsupported EMBEDDING_MODEL. Check backend/.env and restart.'),{safe:true}) }
  const started = Date.now()
  let queryVector
  try {
    ;[queryVector] = await embedBatch([redact(query)],config)
    if (!validVector(queryVector,config.dimensions)) throw Error()
  } catch (err) {
    throw Object.assign(Error(providerIssue(err)),{safe:true})
  } finally {
    if (opts.metrics) opts.metrics.embeddingMs = Date.now()-started
  }
  if (!Array.isArray(queryVector) || queryVector.length !== config.dimensions) throw new Error('Query embedding dimensions do not match configured model');
  const batchSize = BATCH;
  const maxChunks = MAX_CHUNKS;
  const cursor = CodeChunk.find({ repositoryId, embeddingModel: config.name, embedding: { $exists: true, $ne: [] } }).select('_id filePath startLine endLine symbolName chunkType content embedding embeddingModel').lean().cursor({ batchSize });
  const results = [];
  let count = 0;
  for await (const d of cursor) {
    if (++count > maxChunks) break;
    const score = cosineSimilarity(queryVector, d.embedding);
    if (!Number.isFinite(score) || sensitivePath(d.filePath)) continue;
    results.push({ chunkId: String(d._id), filePath: d.filePath, startLine: d.startLine, endLine: d.endLine, symbolName: d.symbolName, chunkType: d.chunkType, content: d.content, score, source: 'vector' });
    if (results.length > topK) {
      results.sort((a,b) => b.score-a.score)
      results.pop()
    }
  }
  if (!results.length) throw Object.assign(Error('No compatible embeddings. Open Indexing Health and repair embeddings.'),{safe:true});
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK).map((x, rank) => ({ ...x, rank }));
}

module.exports = { vectorSearch, cosineSimilarity };
