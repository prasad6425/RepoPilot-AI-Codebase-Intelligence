const mongoose = require('mongoose');
const CodeChunk = require('../../models/CodeChunk');
const { embedBatch } = require('../embedding/embeddingProvider');
const { resolveModelConfig } = require('../embedding/embeddingConfig');
const { VECTOR_INDEX_NAME, DEFAULT_TOP_K, CANDIDATE_FACTOR } = require('./retrievalConfig');

// ── Atlas Vector Search ───────────────────────────────────────────────────────

async function atlasVectorSearch(queryVector, repositoryId, topK, candidates) {
  const repoOid = new mongoose.Types.ObjectId(repositoryId);

  const pipeline = [
    {
      $vectorSearch: {
        index:         VECTOR_INDEX_NAME,
        path:          'embedding',
        queryVector,
        numCandidates: Math.max(candidates * 4, 100),
        limit:         candidates,
        filter:        { repositoryId: repoOid },
      },
    },
    {
      $project: {
        _id: 1, filePath: 1, startLine: 1, endLine: 1,
        symbolName: 1, chunkType: 1, content: 1,
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ];

  const docs = await CodeChunk.aggregate(pipeline);
  return docs.map((d, rank) => ({
    chunkId: d._id.toString(), filePath: d.filePath,
    startLine: d.startLine, endLine: d.endLine,
    symbolName: d.symbolName, chunkType: d.chunkType,
    content: d.content, score: d.score, rank, source: 'vector',
  }));
}

// ── Local cosine-similarity fallback ─────────────────────────────────────────

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot   += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

async function localVectorSearch(queryVector, repositoryId, topK, candidates) {
  // Fetch chunks that have embeddings
  const docs = await CodeChunk.find({
    repositoryId: new mongoose.Types.ObjectId(repositoryId),
    embedding:    { $exists: true, $not: { $size: 0 } },
  })
    .select('_id filePath startLine endLine symbolName chunkType content embedding')
    .lean();

  if (docs.length === 0) {
    throw new Error('No embedded chunks found — run indexing with OPENAI_API_KEY set to enable vector search');
  }

  const scored = docs
    .map((d) => ({ ...d, score: cosineSimilarity(queryVector, d.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, candidates);

  return scored.map((d, rank) => ({
    chunkId: d._id.toString(), filePath: d.filePath,
    startLine: d.startLine, endLine: d.endLine,
    symbolName: d.symbolName, chunkType: d.chunkType,
    content: d.content, score: d.score, rank, source: 'vector',
  }));
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Semantic nearest-neighbour search.
 * Tries Atlas Vector Search first; falls back to in-process cosine similarity
 * when Atlas is unavailable (local MongoDB, M0, or missing index).
 *
 * Throws if embedding the query fails — the caller (chatService) handles
 * degraded mode in that case.
 *
 * @param {string} query
 * @param {string} repositoryId
 * @param {object} [opts]
 * @param {number} [opts.topK]
 * @returns {Promise<RetrievalResult[]>}
 */
async function vectorSearch(query, repositoryId, opts = {}) {
  const topK       = opts.topK ?? DEFAULT_TOP_K;
  const candidates = topK * CANDIDATE_FACTOR;

  // ── 1. Embed the query ────────────────────────────────────────────────────
  const modelConfig = resolveModelConfig();
  let queryVector;
  try {
    const vectors = await embedBatch([query], modelConfig);
    queryVector = vectors[0];
  } catch (err) {
    // No API key or embedding unavailable — treat as degraded, not a hard error
    const msg = err.message || '';
    const isEmbeddingUnavailable =
      msg.includes('OPENAI_API_KEY') ||
      msg.includes('API key') ||
      msg.includes('not set') ||
      msg.includes('401') ||
      msg.includes('Unauthorized');
    if (isEmbeddingUnavailable) {
      throw new Error(`Vector search unavailable: embedding API not configured — ${err.message}`);
    }
    throw new Error(`Vector search failed: could not embed query — ${err.message}`);
  }

  // ── 2. Try Atlas, fall back to local cosine ───────────────────────────────
  try {
    return await atlasVectorSearch(queryVector, repositoryId, topK, candidates);
  } catch (atlasErr) {
    const msg = atlasErr.message || '';
    const isAtlasUnavailable =
      msg.includes('$vectorSearch') ||
      msg.includes('vectorSearch') ||
      msg.includes('requires additional configuration') ||
      msg.includes('not supported') ||
      msg.includes('Unrecognized pipeline stage') ||
      msg.includes('Search index') ||
      msg.includes('PlanExecutor error') ||
      msg.includes('Atlas');

    if (isAtlasUnavailable) {
      console.warn('[vectorService] Atlas Vector Search unavailable, using local cosine fallback');
      return localVectorSearch(queryVector, repositoryId, topK, candidates);
    }
    throw atlasErr;
  }
}

module.exports = { vectorSearch };
