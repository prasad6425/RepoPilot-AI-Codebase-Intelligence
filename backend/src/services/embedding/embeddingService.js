const CodeChunk = require('../../models/CodeChunk');
const { embedBatch } = require('./embeddingProvider');
const { resolveModelConfig } = require('./embeddingConfig');

/**
 * Embed all un-embedded chunks for a repository.
 *
 * "Un-embedded" means embedding === [] OR embeddingModel !== current model
 * (model change forces a full re-embed).
 *
 * Chunks whose contentHash has not changed AND whose embeddingModel matches
 * the current model are skipped — their existing vectors are still valid.
 *
 * @param {string|ObjectId} repositoryId
 * @param {{ onProgress?: (embedded: number, total: number) => void }} [opts]
 * @returns {Promise<{ embedded: number, skipped: number, modelName: string, dimensions: number }>}
 */
async function embedRepository(repositoryId, opts = {}) {
  const modelConfig = resolveModelConfig();
  const { name: modelName, maxBatch, dimensions } = modelConfig;

  // Fetch only chunks that need embedding
  const chunks = await CodeChunk.find({
    repositoryId,
    $or: [
      { embedding: { $size: 0 } },
      { embeddingModel: { $ne: modelName } },
    ],
  }).select('_id content embeddingModel embedding');

  const total = chunks.length;
  let embedded = 0;

  // Process in batches of maxBatch
  for (let i = 0; i < chunks.length; i += maxBatch) {
    const batch = chunks.slice(i, i + maxBatch);
    const texts = batch.map((c) => c.content);

    let vectors;
    try {
      vectors = await embedBatch(texts, modelConfig);
    } catch (err) {
      // Re-throw — caller (indexingJob) decides whether to abort or continue
      throw new Error(`Embedding batch [${i}–${i + batch.length - 1}] failed: ${err.message}`);
    }

    // Bulk-write vectors back
    const ops = batch.map((chunk, j) => ({
      updateOne: {
        filter: { _id: chunk._id },
        update: { $set: { embedding: vectors[j], embeddingModel: modelName } },
      },
    }));
    await CodeChunk.bulkWrite(ops, { ordered: false });

    embedded += batch.length;
    opts.onProgress?.(embedded, total);
  }

  const skipped = (await CodeChunk.countDocuments({ repositoryId })) - total;

  return { embedded, skipped, modelName, dimensions };
}

module.exports = { embedRepository };
