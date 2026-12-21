const CodeChunk = require('../../models/CodeChunk');
const RepoFile = require('../../models/RepoFile');

/**
 * Persist an array of RawChunks for one file.
 *
 * Uses bulkWrite with upsert so re-indexing a file is idempotent:
 * unchanged chunks (same contentHash) are left untouched; changed
 * chunks are updated in place; new chunks are inserted.
 *
 * Stale chunks from a previous index run (higher chunkIndex than the
 * new set) are deleted to avoid ghost results in retrieval.
 *
 * @param {mongoose.Types.ObjectId} repositoryId
 * @param {mongoose.Types.ObjectId} fileId
 * @param {RawChunk[]}              rawChunks   Output of buildChunks()
 * @returns {Promise<number>}       Number of chunks written
 */
async function persistChunks(repositoryId, fileId, rawChunks) {
  if (rawChunks.length === 0) {
    await CodeChunk.deleteMany({ fileId });
    await RepoFile.findByIdAndUpdate(fileId, { chunkCount: 0 });
    return 0;
  }

  const ops = rawChunks.map((chunk) => ({
    updateOne: {
      filter: { fileId, chunkIndex: chunk.chunkIndex },
      update: {
        $set: {
          repositoryId,
          fileId,
          filePath: chunk.filePath,
          content: chunk.content,
          startLine: chunk.startLine,
          endLine: chunk.endLine,
          chunkType: chunk.chunkType,
          symbolName: chunk.symbolName,
          contentHash: chunk.contentHash,
          chunkIndex: chunk.chunkIndex,
          // Reset embeddings so the embedding job knows to re-embed changed chunks
          embedding: [],
          bm25Tokens: [],
        },
      },
      upsert: true,
    },
  }));

  await CodeChunk.bulkWrite(ops, { ordered: false });

  // Remove stale chunks from a previous (larger) index run
  await CodeChunk.deleteMany({ fileId, chunkIndex: { $gte: rawChunks.length } });

  await RepoFile.findByIdAndUpdate(fileId, { chunkCount: rawChunks.length });

  return rawChunks.length;
}

module.exports = { persistChunks };
