/**
 * Chunking configuration.
 *
 * MAX_CHUNK_LINES   – hard ceiling on lines per chunk.
 * OVERLAP_LINES     – lines re-included at the start of the next sub-chunk
 *                     when a large symbol is split. Provides context continuity
 *                     for the embedding model without duplicating full chunks.
 * MIN_CHUNK_LINES   – chunks shorter than this are merged into the previous one
 *                     or discarded (prevents near-empty embeddings).
 * IMPORT_BLOCK_MAX  – consecutive import/export lines grouped into one chunk.
 */
const CHUNKING_CONFIG = {
  MAX_CHUNK_LINES: 60,
  OVERLAP_LINES: 10,
  MIN_CHUNK_LINES: 3,
  IMPORT_BLOCK_MAX: 80,
};

module.exports = CHUNKING_CONFIG;
