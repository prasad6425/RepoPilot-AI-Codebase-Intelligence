const mongoose = require('mongoose');

const indexJobSchema = new mongoose.Schema(
  {
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed'],
      default: 'queued',
    },
    // Running counters updated as the job progresses
    action: String, issue: String, durationMs: Number,
    added: Number, modified: Number, deleted: Number, reused: Number,
    filesTotal: {
      type: Number,
      default: 0,
    },
    filesProcessed: {
      type: Number,
      default: 0,
    },
    chunksCreated: {
      type: Number,
      default: 0,
    },
    startedAt: {
      type: Date,
    },
    completedAt: {
      type: Date,
    },
    // Populated only when status === 'failed'
    errorMessage: {
      type: String,
    },
    // Files that failed chunking/embedding (non-fatal — job can still complete)
    filesFailed: {
      type: Number,
      default: 0,
    },
    chunksEmbedded: {
      type: Number,
      default: 0,
    },
    // Which embedding model was used for this run
    embeddingModel: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('IndexJob', indexJobSchema);
