const mongoose = require('mongoose');

const codeChunkSchema = new mongoose.Schema(
  {
    repositoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RepoFile',
      required: true,
      index: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    // The raw text slice sent to the embedding model
    content: {
      type: String,
      required: true,
    },
    // Source location within the original file
    startLine: {
      type: Number,
      required: true,
    },
    endLine: {
      type: Number,
      required: true,
    },
    // Dense vector from the embedding model (e.g. 1536-dim for text-embedding-3-small)
    embedding: {
      type: [Number],
      default: [],
    },
    // Pre-tokenised terms for BM25 sparse retrieval
    bm25Tokens: {
      type: [String],
      default: [],
    },
    // Chunk position within its file (0-based) for ordered reconstruction
    chunkIndex: {
      type: Number,
      required: true,
    },
    // 'function' | 'class' | 'import-block' | 'file-header' | 'sliding-window'
    chunkType: {
      type: String,
      default: 'sliding-window',
    },
    // Primary symbol name this chunk belongs to (empty string for non-symbol chunks)
    symbolName: {
      type: String,
      default: '',
    },
    // SHA-256 hex of content — used for change detection / dedup
    contentHash: {
      type: String,
      default: '',
    },
    // Which model produced the embedding vector stored here
    embeddingModel: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

codeChunkSchema.index({repositoryId:1,fileId:1,chunkIndex:1});
codeChunkSchema.index({repositoryId:1,embeddingModel:1});
module.exports = mongoose.model('CodeChunk', codeChunkSchema);
