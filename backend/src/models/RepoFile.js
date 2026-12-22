const mongoose = require('mongoose');

const repoFileSchema = new mongoose.Schema(
  {
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    filePath: {
      type: String,
      required: [true, 'File path is required'],
      trim: true,
    },
    language: {
      type: String,
      enum: ['javascript', 'python', 'unknown'],
      default: 'unknown',
    },
    content: {
      type: String,
      default: "",
    },
    size: {
      type: Number, // bytes
      required: true,
    },
    // Total chunks produced from this file
    indexedHash: String,
    chunkCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Compound unique index: a file path is unique within a repository
repoFileSchema.index({ repositoryId: 1, filePath: 1 }, { unique: true });

module.exports = mongoose.model('RepoFile', repoFileSchema);
