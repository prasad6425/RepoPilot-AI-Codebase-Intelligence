const { RRF_K, DEFAULT_TOP_K } = require('./retrievalConfig');

/**
 * Reciprocal Rank Fusion.
 *
 * Given N ranked lists, each item receives a contribution of 1 / (k + rank)
 * for every list it appears in (rank is 0-based).  Scores are summed across
 * lists, then results are sorted descending by fused score.
 *
 * Deduplication is by chunkId — the first occurrence's metadata is kept.
 *
 * @param {RetrievalResult[][]} rankedLists   One array per retriever, each
 *                                            item must have { chunkId, rank }.
 * @param {object} [opts]
 * @param {number} [opts.k]      RRF smoothing constant (default 60)
 * @param {number} [opts.topK]   How many results to return
 * @returns {FusedResult[]}
 */
function reciprocalRankFusion(rankedLists, opts = {}) {
  const k    = opts.k    ?? RRF_K;
  const topK = opts.topK ?? DEFAULT_TOP_K;

  // chunkId → { metadata, fusedScore, sources }
  const scoreMap = new Map();

  for (const list of rankedLists) {
    for (const item of list) {
      const { chunkId, rank, source, score, ...meta } = item;
      const contribution = 1 / (k + rank + 1); // rank is 0-based → +1

      if (!scoreMap.has(chunkId)) {
        scoreMap.set(chunkId, {
          chunkId,
          ...meta,
          fusedScore: 0,
          sources: [],
          sourceScores: {},
        });
      }

      const entry = scoreMap.get(chunkId);
      entry.fusedScore += contribution;
      entry.sources.push(source);
      entry.sourceScores[source] = score; // raw score from that retriever
    }
  }

  return [...scoreMap.values()]
    .sort((a, b) => b.fusedScore - a.fusedScore || a.chunkId.localeCompare(b.chunkId))
    .slice(0, topK);
}

module.exports = { reciprocalRankFusion };
