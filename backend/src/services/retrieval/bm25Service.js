const CodeChunk = require('../../models/CodeChunk');
const { sensitivePath } = require('../../utils/sourceSafety');
const { KEYWORD_TOP_K: DEFAULT_TOP_K, MAX_CHUNKS } = require('./retrievalConfig');

function tokenize(text = '') {
  const words = String(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').match(/[A-Za-z]+|\d+|_[A-Za-z0-9]+/g) || [];
  return words.flatMap((w) => w.toLowerCase().split('_').filter(Boolean));
}

function bm25Rank(documents, query, { k1 = Number(process.env.BM25_K1 || 1.5), b = Number(process.env.BM25_B || 0.75), topK = DEFAULT_TOP_K } = {}) {
  if(!Number.isFinite(k1) || k1<=0) k1=1.5
  if(!Number.isFinite(b) || b<0 || b>1) b=.75
  const stop = new Set('a an how is are does do where what when which the of this that for used in if be i with and using explain please'.split(' '))
  const queryTerms = [...new Set(tokenize(query).filter(term=>!stop.has(term)))]
  if (/architecture|overview|project do/i.test(query)) queryTerms.push('readme','docker','requirements','package')
  if (/communicat|frontend|api route/i.test(query)) queryTerms.push('websocket','fetch','axios')


  const df = new Map(queryTerms.map(t => [t,0]))
  const prepared = documents.filter(d => !sensitivePath(d.filePath)).map((doc) => {
    const fields = `${doc.content || ''} ${doc.filePath || ''} ${doc.symbolName || ''}`;
    const tokens = tokenize(fields);
    const tf = new Map();
    for (const term of tokens) if (df.has(term)) tf.set(term, (tf.get(term) || 0) + 1);
    for (const term of tf.keys()) df.set(term,df.get(term)+1)
    return { doc, tf, length: tokens.length };
  });
  const avgdl = prepared.reduce((sum, x) => sum + x.length, 0) / (prepared.length || 1);
  const scored = prepared.map(({ doc, tf, length }) => {
    let score = 0;
    for (const term of queryTerms) {
      const frequency = tf.get(term) || 0;
      if (!frequency) continue;
      const matches = df.get(term);
      const idf = Math.log(1 + (prepared.length - matches + 0.5) / (matches + 0.5));
      score += idf * (frequency * (k1 + 1)) / (frequency + k1 * (1 - b + b * length / (avgdl || 1)));
    }
    return { ...doc, score };
  }).filter((x) => x.score > 0).sort((a, b2) => b2.score - a.score).slice(0, topK);
  return scored.map((d, rank) => ({ chunkId: String(d._id), filePath: d.filePath, startLine: d.startLine, endLine: d.endLine, symbolName: d.symbolName, chunkType: d.chunkType, content: d.content, score: d.score, rank, source: 'keyword' }));
}

async function keywordSearch(query, repositoryId, opts = {}) {
  const topK = opts.topK ?? DEFAULT_TOP_K;
  const limit = MAX_CHUNKS;
  const docs = await CodeChunk.find({ repositoryId }).select('_id filePath startLine endLine symbolName chunkType content').limit(limit).lean();
  if (opts.metrics) {
    opts.metrics.scanned = docs.length
    opts.metrics.indexTokensEstimate = Math.ceil(docs.reduce((sum,d) => sum+d.content.length,0)/4)
    opts.metrics.limitReached = docs.length === limit
  }
  return bm25Rank(docs, query, { ...opts, topK });
}

module.exports = { keywordSearch, tokenize, bm25Rank };
