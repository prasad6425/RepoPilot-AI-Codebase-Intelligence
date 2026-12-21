const RepoFile   = require('../models/RepoFile');
const IndexJob   = require('../models/IndexJob');
const Repository = require('../models/Repository');
const CodeChunk  = require('../models/CodeChunk');
const { chunkAndPersistFile } = require('../services/chunker');
const { embedRepository }     = require('../services/embedding/embeddingService');

/**
 * Run the full indexing pipeline for a repository asynchronously.
 *
 * Designed to be fire-and-forget from the import controller:
 *   runIndexingJob(repositoryId, jobId).catch(console.error);
 *
 * Error strategy:
 *  - A single file failing to chunk does NOT abort the job.
 *    The error is recorded in filesFailed and the job continues.
 *  - An embedding failure for the whole batch IS non-fatal for the job record
 *    — chunks are already persisted and can be re-embedded on the next run.
 *  - Any unexpected top-level error marks the job as 'failed' with a message,
 *    and sets Repository.indexStatus to 'failed'.
 *
 * @param {string|ObjectId} repositoryId
 * @param {string|ObjectId} jobId
 */
async function runIndexingJob(repositoryId, jobId) {
  // ── 1. Mark job as processing ─────────────────────────────────────────────
  await IndexJob.findByIdAndUpdate(jobId, {
    status: 'processing',
    startedAt: new Date(),
  });
  await Repository.findByIdAndUpdate(repositoryId, { indexStatus: 'processing' });

  try {
    // ── 2. Load all files for this repository ───────────────────────────────
    const files = await RepoFile.find({ repositoryId }).select('_id filePath language content');

    await IndexJob.findByIdAndUpdate(jobId, { filesTotal: files.length });

    // ── 3. Chunk every file (per-file errors are isolated) ──────────────────
    let totalChunks = 0;
    let filesFailed = 0;

    for (const file of files) {
      try {
        const { chunkCount } = await chunkAndPersistFile({
          repositoryId,
          fileId:   file._id,
          filePath: file.filePath,
          source:   file.content,
        });
        totalChunks += chunkCount;
      } catch (err) {
        filesFailed += 1;
        console.error(`[IndexJob ${jobId}] chunking failed for ${file.filePath}: ${err.message}`);
      }

      await IndexJob.findByIdAndUpdate(jobId, { $inc: { filesProcessed: 1 } });
    }

    // ── 4. Embed all chunks ─────────────────────────────────────────────────
    let embeddingResult = { embedded: 0, skipped: 0, modelName: '', dimensions: 0 };

    try {
      embeddingResult = await embedRepository(repositoryId, {
        onProgress: async (done) => {
          await IndexJob.findByIdAndUpdate(jobId, { chunksEmbedded: done });
        },
      });
    } catch (err) {
      console.error(`[IndexJob ${jobId}] embedding phase failed: ${err.message}`);
      filesFailed += 1;
    }

    // ── 5. Final repository-level totals ────────────────────────────────────
    const finalChunkCount = await CodeChunk.countDocuments({ repositoryId });
    const finalStatus = filesFailed > 0 && totalChunks === 0 ? 'failed' : 'completed';

    await IndexJob.findByIdAndUpdate(jobId, {
      status:         finalStatus,
      completedAt:    new Date(),
      chunksCreated:  totalChunks,
      chunksEmbedded: embeddingResult.embedded,
      filesFailed,
      embeddingModel: embeddingResult.modelName,
      ...(finalStatus === 'failed' && {
        errorMessage: 'All files failed to chunk. Check server logs for details.',
      }),
    });

    await Repository.findByIdAndUpdate(repositoryId, {
      indexStatus: finalStatus,
      chunkCount:  finalChunkCount,
    });
  } catch (err) {
    console.error(`[IndexJob ${jobId}] fatal error: ${err.message}`);

    await IndexJob.findByIdAndUpdate(jobId, {
      status:       'failed',
      completedAt:  new Date(),
      errorMessage: err.message,
    });

    await Repository.findByIdAndUpdate(repositoryId, { indexStatus: 'failed' });
  }
}

module.exports = { runIndexingJob };
