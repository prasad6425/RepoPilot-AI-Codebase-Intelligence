const CodeChunk = require('../../models/CodeChunk');
const { DEFAULT_TOP_K } = require('./retrievalConfig');

function tokenize(text = '') {
  const words = String(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').match(/[A-Za-z]+|\d+|_[A-Za-z0-9]+/g) || [];
  return words.flatMap((w) => w.toLowerCase().split('_').filter(Boolean));
}

function bm25Rank(documents, query, { k1 = Number(process.env.BM25_K1 || 1.5), b = Number(process.env.BM25_B || 0.75), topK = DEFAULT_TOP_K } = {}) {
  const queryTerms = [...new Set(tokenize(query))];
  const prepared = documents.map((doc) => {
    const fields = `${doc.content || ''} ${doc.filePath || ''} ${doc.symbolName || ''}`;
    const tokens = tokenize(fields);
    const tf = new Map();
    for (const term of tokens) tf.set(term, (tf.get(term) || 0) + 1);
    return { doc, tf, length: tokens.length };
  });
  const avgdl = prepared.reduce((sum, x) => sum + x.length, 0) / (prepared.length || 1);
  const scored = prepared.map(({ doc, tf, length }) => {
    let score = 0;
    for (const term of queryTerms) {
      const frequency = tf.get(term) || 0;
      if (!frequency) continue;
      const df = prepared.reduce((n, item) => n + (item.tf.has(term) ? 1 : 0), 0);
      const idf = Math.log(1 + (prepared.length - df + 0.5) / (df + 0.5));
      score += idf * (frequency * (k1 + 1)) / (frequency + k1 * (1 - b + b * length / (avgdl || 1)));
    }
    return { ...doc, score };
  }).filter((x) => x.score > 0).sort((a, b2) => b2.score - a.score).slice(0, topK);
  return scored.map((d, rank) => ({ chunkId: String(d._id), filePath: d.filePath, startLine: d.startLine, endLine: d.endLine, symbolName: d.symbolName, chunkType: d.chunkType, content: d.content, score: d.score, rank, source: 'keyword' }));
}

async function keywordSearch(query, repositoryId, opts = {}) {
  const topK = opts.topK ?? DEFAULT_TOP_K;
  const limit = Math.min(Number(process.env.LOCAL_SEARCH_MAX_CHUNKS || 20000), Math.max(topK, opts.maxChunks || 20000));
  const docs = await CodeChunk.find({ repositoryId }).select('_id filePath startLine endLine symbolName chunkType content').limit(limit).lean();
  return bm25Rank(docs, query, { ...opts, topK });
}

module.exports = { keywordSearch, tokenize, bm25Rank };
