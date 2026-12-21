const mongoose = require('mongoose');
const CodeChunk = require('../../models/CodeChunk');
const { SEARCH_INDEX_NAME, DEFAULT_TOP_K, CANDIDATE_FACTOR } = require('./retrievalConfig');

// ── Atlas Search (BM25) ───────────────────────────────────────────────────────

async function atlasKeywordSearch(query, repositoryId, topK, candidates) {
  const repoOid = new mongoose.Types.ObjectId(repositoryId);

  const pipeline = [
    {
      $search: {
        index: SEARCH_INDEX_NAME,
        compound: {
          must: [
            {
              text: {
                query,
                path: ['content', 'symbolName', 'filePath'],
                fuzzy: { maxEdits: 1, prefixLength: 3 },
              },
            },
          ],
          filter: [
            {
              equals: { path: 'repositoryId', value: repoOid },
            },
          ],
        },
      },
    },
    { $limit: candidates },
    {
      $project: {
        _id: 1, filePath: 1, startLine: 1, endLine: 1,
        symbolName: 1, chunkType: 1, content: 1,
        score: { $meta: 'searchScore' },
      },
    },
  ];

  const docs = await CodeChunk.aggregate(pipeline);
  return docs.map((d, rank) => ({
    chunkId: d._id.toString(), filePath: d.filePath,
    startLine: d.startLine, endLine: d.endLine,
    symbolName: d.symbolName, chunkType: d.chunkType,
    content: d.content, score: d.score, rank, source: 'keyword',
  }));
}

// ── Local MongoDB regex fallback ──────────────────────────────────────────────

/**
 * Tokenise a query string into individual terms for regex matching.
 * Strips punctuation, lowercases, deduplicates.
 */
function tokenise(query) {
  return [...new Set(
    query.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean)
  )];
}

/**
 * Score a chunk against query tokens using a simple TF-style count.
 * Returns a number in [0, 1].
 */
function scoreChunk(content, tokens) {
  const lower = content.toLowerCase();
  let hits = 0;
  for (const t of tokens) {
    // Count occurrences
    let pos = 0;
    while ((pos = lower.indexOf(t, pos)) !== -1) { hits++; pos += t.length; }
  }
  // Normalise by content length to avoid huge chunks dominating
  return hits / (1 + content.length / 500);
}

async function localKeywordSearch(query, repositoryId, topK, candidates) {
  const tokens = tokenise(query);
  if (tokens.length === 0) return [];

  // Build an $or of regex conditions across content, symbolName, filePath
  const regexConditions = tokens.map((t) => ({
    $or: [
      { content:    { $regex: t, $options: 'i' } },
      { symbolName: { $regex: t, $options: 'i' } },
      { filePath:   { $regex: t, $options: 'i' } },
    ],
  }));

  const docs = await CodeChunk.find({
    repositoryId: new mongoose.Types.ObjectId(repositoryId),
    $or: regexConditions,
  })
    .select('_id filePath startLine endLine symbolName chunkType content')
    .limit(candidates * 2)
    .lean();

  // Score and sort
  const scored = docs
    .map((d) => ({ ...d, score: scoreChunk(d.content + ' ' + d.symbolName + ' ' + d.filePath, tokens) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, candidates);

  return scored.map((d, rank) => ({
    chunkId: d._id.toString(), filePath: d.filePath,
    startLine: d.startLine, endLine: d.endLine,
    symbolName: d.symbolName, chunkType: d.chunkType,
    content: d.content, score: d.score, rank, source: 'keyword',
  }));
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * BM25 keyword search.
 * Tries Atlas Search first; falls back to local regex search on any error
 * (covers local MongoDB, Atlas M0, and missing index scenarios).
 *
 * @param {string} query
 * @param {string} repositoryId
 * @param {object} [opts]
 * @param {number} [opts.topK]
 * @returns {Promise<RetrievalResult[]>}
 */
async function keywordSearch(query, repositoryId, opts = {}) {
  const topK       = opts.topK ?? DEFAULT_TOP_K;
  const candidates = topK * CANDIDATE_FACTOR;

  try {
    return await atlasKeywordSearch(query, repositoryId, topK, candidates);
  } catch (atlasErr) {
    // Atlas Search not available (local MongoDB, M0, or index not created)
    const msg = atlasErr.message || '';
    const isAtlasUnavailable =
      msg.includes('$search') ||
      msg.includes('Search') ||
      msg.includes('search index') ||
      msg.includes('requires additional configuration') ||
      msg.includes('not supported') ||
      msg.includes('Unrecognized pipeline stage');

    if (isAtlasUnavailable) {
      console.warn('[bm25Service] Atlas Search unavailable, using local regex fallback');
      return localKeywordSearch(query, repositoryId, topK, candidates);
    }
    throw atlasErr;
  }
}

module.exports = { keywordSearch };
