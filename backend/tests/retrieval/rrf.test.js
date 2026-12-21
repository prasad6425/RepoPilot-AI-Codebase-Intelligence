const { reciprocalRankFusion } = require('../../src/services/retrieval/rrfService');

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Build a ranked list from a plain array of ids, with dummy metadata. */
function makeList(ids, source) {
  return ids.map((id, rank) => ({
    chunkId:    id,
    rank,
    source,
    score:      1 / (rank + 1),   // synthetic raw score
    filePath:   `file_${id}.py`,
    startLine:  1,
    endLine:    10,
    symbolName: `sym_${id}`,
    chunkType:  'function',
    content:    `content of ${id}`,
  }));
}

// ── Basic fusion ──────────────────────────────────────────────────────────────

describe('reciprocalRankFusion – basic', () => {
  test('returns empty array when both lists are empty', () => {
    expect(reciprocalRankFusion([[], []])).toEqual([]);
  });

  test('returns items from a single list in rank order', () => {
    const list = makeList(['a', 'b', 'c'], 'keyword');
    const result = reciprocalRankFusion([list], { topK: 3 });
    expect(result.map((r) => r.chunkId)).toEqual(['a', 'b', 'c']);
  });

  test('item appearing in both lists scores higher than item in one list', () => {
    // 'shared' is rank-0 in keyword and rank-0 in vector
    // 'keyword_only' is rank-1 in keyword only
    const kw = makeList(['shared', 'keyword_only'], 'keyword');
    const vec = makeList(['shared', 'vector_only'],  'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 10 });

    const sharedEntry = result.find((r) => r.chunkId === 'shared');
    const kwOnly      = result.find((r) => r.chunkId === 'keyword_only');
    const vecOnly     = result.find((r) => r.chunkId === 'vector_only');

    expect(sharedEntry.fusedScore).toBeGreaterThan(kwOnly.fusedScore);
    expect(sharedEntry.fusedScore).toBeGreaterThan(vecOnly.fusedScore);
  });

  test('fused score equals sum of 1/(k+rank+1) contributions', () => {
    const k = 60;
    // 'a' is rank-0 in keyword (contribution = 1/61) and rank-1 in vector (1/62)
    const kw  = makeList(['a', 'b'], 'keyword');
    const vec = makeList(['c', 'a'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { k, topK: 10 });

    const a = result.find((r) => r.chunkId === 'a');
    const expected = 1 / (k + 0 + 1) + 1 / (k + 1 + 1);
    expect(a.fusedScore).toBeCloseTo(expected, 10);
  });
});

// ── Deduplication ─────────────────────────────────────────────────────────────

describe('reciprocalRankFusion – deduplication', () => {
  test('each chunkId appears at most once in output', () => {
    const kw  = makeList(['a', 'b', 'c'], 'keyword');
    const vec = makeList(['b', 'a', 'd'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 10 });
    const ids = result.map((r) => r.chunkId);
    expect(ids.length).toBe(new Set(ids).size);
  });

  test('metadata from first occurrence is preserved', () => {
    const kw  = makeList(['x'], 'keyword');
    const vec = makeList(['x'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 5 });
    expect(result[0].filePath).toBe('file_x.py');
    expect(result[0].symbolName).toBe('sym_x');
  });
});

// ── Source metadata ───────────────────────────────────────────────────────────

describe('reciprocalRankFusion – source metadata', () => {
  test('sources array lists all retrievers that returned the chunk', () => {
    const kw  = makeList(['a'], 'keyword');
    const vec = makeList(['a'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 5 });
    expect(result[0].sources).toContain('keyword');
    expect(result[0].sources).toContain('vector');
  });

  test('sourceScores contains raw score from each retriever', () => {
    const kw  = makeList(['a'], 'keyword');
    const vec = makeList(['a'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 5 });
    expect(typeof result[0].sourceScores.keyword).toBe('number');
    expect(typeof result[0].sourceScores.vector).toBe('number');
  });

  test('chunk only in keyword list has sources = ["keyword"]', () => {
    const kw  = makeList(['a'], 'keyword');
    const vec = makeList(['b'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 5 });
    const a = result.find((r) => r.chunkId === 'a');
    expect(a.sources).toEqual(['keyword']);
  });
});

// ── topK truncation ───────────────────────────────────────────────────────────

describe('reciprocalRankFusion – topK', () => {
  test('returns at most topK results', () => {
    const kw  = makeList(['a','b','c','d','e'], 'keyword');
    const vec = makeList(['e','d','c','b','a'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 3 });
    expect(result.length).toBe(3);
  });

  test('returns fewer than topK when total unique chunks < topK', () => {
    const kw  = makeList(['a', 'b'], 'keyword');
    const vec = makeList(['a', 'b'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 10 });
    expect(result.length).toBe(2);
  });
});

// ── Configurable k ────────────────────────────────────────────────────────────

describe('reciprocalRankFusion – configurable k', () => {
  test('lower k amplifies rank differences', () => {
    // With k=1: rank-0 score = 1/2 = 0.5, rank-1 score = 1/3 ≈ 0.333
    // With k=60: rank-0 score = 1/61 ≈ 0.0164, rank-1 score = 1/62 ≈ 0.0161
    const kw = makeList(['first', 'second'], 'keyword');

    const resultLowK  = reciprocalRankFusion([kw], { k: 1,  topK: 2 });
    const resultHighK = reciprocalRankFusion([kw], { k: 60, topK: 2 });

    const diffLow  = resultLowK[0].fusedScore  - resultLowK[1].fusedScore;
    const diffHigh = resultHighK[0].fusedScore - resultHighK[1].fusedScore;

    expect(diffLow).toBeGreaterThan(diffHigh);
  });

  test('uses default k=60 when not specified', () => {
    const kw = makeList(['a'], 'keyword');
    const result = reciprocalRankFusion([kw]);
    expect(result[0].fusedScore).toBeCloseTo(1 / 61, 10);
  });
});

// ── Ordering stability ────────────────────────────────────────────────────────

describe('reciprocalRankFusion – ordering', () => {
  test('results are sorted descending by fusedScore', () => {
    const kw  = makeList(['a','b','c','d'], 'keyword');
    const vec = makeList(['d','c','b','a'], 'vector');
    const result = reciprocalRankFusion([kw, vec], { topK: 10 });
    for (let i = 1; i < result.length; i++) {
      expect(result[i - 1].fusedScore).toBeGreaterThanOrEqual(result[i].fusedScore);
    }
  });

  test('ties broken deterministically by chunkId', () => {
    // 'alpha' and 'beta' both appear at rank-0 in separate single-item lists
    const list1 = makeList(['alpha'], 'keyword');
    const list2 = makeList(['beta'],  'vector');
    const r1 = reciprocalRankFusion([list1, list2], { topK: 2 });
    const r2 = reciprocalRankFusion([list1, list2], { topK: 2 });
    expect(r1.map((r) => r.chunkId)).toEqual(r2.map((r) => r.chunkId));
  });
});

// ── Three-way fusion ──────────────────────────────────────────────────────────

describe('reciprocalRankFusion – three lists', () => {
  test('handles more than two ranked lists', () => {
    const l1 = makeList(['a', 'b'], 'keyword');
    const l2 = makeList(['b', 'c'], 'vector');
    const l3 = makeList(['a', 'c'], 'rerank');
    const result = reciprocalRankFusion([l1, l2, l3], { topK: 10 });

    // 'a' appears in l1 (rank 0) and l3 (rank 0) → two contributions
    // 'b' appears in l1 (rank 1) and l2 (rank 0) → two contributions
    // 'c' appears in l2 (rank 1) and l3 (rank 1) → two contributions
    expect(result.length).toBe(3);
    const ids = result.map((r) => r.chunkId);
    expect(ids).toContain('a');
    expect(ids).toContain('b');
    expect(ids).toContain('c');
  });
});
