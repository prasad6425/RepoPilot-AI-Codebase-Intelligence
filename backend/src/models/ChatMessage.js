const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChatSession',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: [true, 'Message content is required'],
    },
    // Chunks the assistant used to generate this response (assistant turns only)
    retrieval: mongoose.Schema.Types.Mixed,
    degraded: Boolean,
    citations: [
      {
        chunkId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'CodeChunk',
        },
        filePath: String,
        startLine: Number,
        endLine: Number,
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('ChatMessage', chatMessageSchema);
