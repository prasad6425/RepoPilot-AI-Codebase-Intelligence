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
    return {chunkCount:0,reused:0};
  }

  const old = await CodeChunk.find({repositoryId,fileId}).select('chunkIndex contentHash startLine endLine symbolName chunkType').lean()
  const previous = new Map(old.map(c=>[c.chunkIndex,c]))
  const changed = rawChunks.filter(c=>{
    const item = previous.get(c.chunkIndex)
    return !item || ['contentHash','startLine','endLine','symbolName','chunkType'].some(k=>item[k]!==c[k])
  })
  const ops = changed.map((chunk) => ({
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
          embedding: [], embeddingModel: '',
          bm25Tokens: [],
        },
      },
      upsert: true,
    },
  }));

  if (ops.length) await CodeChunk.bulkWrite(ops, { ordered: false });

  // Remove stale chunks from a previous (larger) index run
  await CodeChunk.deleteMany({ fileId, chunkIndex: { $gte: rawChunks.length } });

  await RepoFile.findByIdAndUpdate(fileId, { chunkCount: rawChunks.length });

  return {chunkCount:rawChunks.length,reused:rawChunks.length-changed.length};
}

module.exports = { persistChunks };
