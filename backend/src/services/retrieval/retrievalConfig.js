/**
 * Shared retrieval configuration.
 *
 * SEARCH_INDEX_NAME   – name of the Atlas Search (BM25) index on CodeChunk.
 * VECTOR_INDEX_NAME   – name of the Atlas Vector Search index on CodeChunk.
 * DEFAULT_TOP_K       – how many results to return to the caller.
 * CANDIDATE_FACTOR    – multiplier applied to topK when fetching candidates
 *                       from each retriever before fusion; wider nets improve
 *                       recall at the cost of slightly more work.
 * RRF_K               – RRF smoothing constant (default 60, from the original
 *                       paper). Higher values flatten score differences between
 *                       ranks; lower values amplify them.
 */
const RETRIEVAL_CONFIG = {
  SEARCH_INDEX_NAME: process.env.ATLAS_SEARCH_INDEX  || 'code_chunks_text',
  VECTOR_INDEX_NAME: process.env.ATLAS_VECTOR_INDEX  || 'code_chunks_vector',
  DEFAULT_TOP_K:     Number(process.env.HYBRID_TOP_K || 8),
  CANDIDATE_FACTOR:  3,   // fetch topK * 3 candidates from each retriever
  RRF_K:             Number(process.env.RRF_K || 60),
};

module.exports = RETRIEVAL_CONFIG;
