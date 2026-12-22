const mongoose = require('mongoose');

const repositorySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Repository name is required'],
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    source: {
      type: String,
      enum: ['github', 'zip'],
      required: true,
    },
    // Populated for github source
    githubUrl: {
      type: String,
      trim: true,
    },
    // Populated for zip source — stored object key (e.g. S3 key or local path)
    zipStoragePath: {
      type: String,
    },
    defaultBranch: {
      type: String,
      default: 'main',
    },
    languages: {
      type: [String], // e.g. ['javascript', 'python']
      default: [],
    },
    // Mirrors the latest IndexJob status for quick reads
    indexStatus: {
      type: String,
      enum: ['pending', 'queued', 'processing', 'completed', 'failed'],
      default: 'pending',
    },
    workerPid: {type:Number,select:false},
    fileCount: {
      type: Number,
      default: 0,
    },
    chunkCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Repository', repositorySchema);
