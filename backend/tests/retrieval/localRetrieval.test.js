const { bm25Rank, tokenize } = require('../../src/services/retrieval/bm25Service');
const { cosineSimilarity } = require('../../src/services/retrieval/vectorService');
const { reciprocalRankFusion } = require('../../src/services/retrieval/rrfService');

describe('local retrieval algorithms', () => {
  test('tokenizes camelCase, snake_case and identifiers', () => {
    expect(tokenize('loadUser_data')).toEqual(['load', 'user', 'data']);
  });
  test('BM25 ranks relevant content, paths and symbols', () => {
    const docs = [
      { _id: '1', content: 'predict model output', filePath: 'src/predict.py', symbolName: 'predictModel' },
      { _id: '2', content: 'styles and layout', filePath: 'styles.py', symbolName: 'buildStyles' },
    ];
    expect(bm25Rank(docs, 'predict model', { topK: 1 })[0].chunkId).toBe('1');
    expect(bm25Rank(docs, 'buildStyles', { topK: 2 })[0].chunkId).toBe('2');
  });
  test('cosine validates dimensions and computes similarity', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
    expect(cosineSimilarity([1], [1, 0])).toBeNull();
  });
  test('RRF deduplicates chunks across retrievers', () => {
    const results = reciprocalRankFusion([
      [{ chunkId: 'a', rank: 0, filePath: 'a.py', source: 'keyword' }],
      [{ chunkId: 'b', rank: 0, source: 'vector' }, { chunkId: 'a', rank: 1, filePath: 'a.py', source: 'vector' }],
    ], { topK: 5 });
    expect(results.map((x) => x.chunkId)).toEqual(['a', 'b']);
    expect(results[0].sources).toEqual(['keyword', 'vector']);
  });
});
