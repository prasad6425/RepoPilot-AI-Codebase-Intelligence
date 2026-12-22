const CodeChunk = require('../../models/CodeChunk');
const { embedBatch } = require('../embedding/embeddingProvider');
const { resolveModelConfig } = require('../embedding/embeddingConfig');
const { DEFAULT_TOP_K } = require('./retrievalConfig');

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return null;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return null;
    dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : null;
}

async function vectorSearch(query, repositoryId, opts = {}) {
  const topK = opts.topK ?? DEFAULT_TOP_K;
  const config = resolveModelConfig();
  const [queryVector] = await embedBatch([query], config);
  if (!Array.isArray(queryVector) || queryVector.length !== config.dimensions) throw new Error('Query embedding dimensions do not match configured model');
  const batchSize = Math.min(1000, Math.max(50, Number(process.env.VECTOR_BATCH_SIZE || 500)));
  const maxChunks = Number(process.env.LOCAL_SEARCH_MAX_CHUNKS || 20000);
  const cursor = CodeChunk.find({ repositoryId, embeddingModel: config.name, embedding: { $exists: true, $ne: [] } }).select('_id filePath startLine endLine symbolName chunkType content embedding embeddingModel').lean().cursor({ batchSize });
  const results = [];
  let count = 0;
  for await (const d of cursor) {
    if (++count > maxChunks) break;
    const score = cosineSimilarity(queryVector, d.embedding);
    if (score === null) continue;
    results.push({ chunkId: String(d._id), filePath: d.filePath, startLine: d.startLine, endLine: d.endLine, symbolName: d.symbolName, chunkType: d.chunkType, content: d.content, score, source: 'vector' });
  }
  if (!results.length) throw new Error(`No valid embeddings for model ${config.name}; re-index repository to enable semantic search`);
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK).map((x, rank) => ({ ...x, rank }));
}

module.exports = { vectorSearch, cosineSimilarity };
