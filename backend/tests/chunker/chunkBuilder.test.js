const path = require('path');
const fs = require('fs');
const { buildChunks } = require('../../src/services/chunker/chunkBuilder');
const { parseFile } = require('../../src/services/parsers/parserRegistry');

const FIXTURES = path.join(__dirname, 'fixtures');
const SMALL_FIXTURES = path.join(__dirname, '..', 'parsers', 'fixtures');

// ── Helpers ────────────────────────────────────────────────────────────────
async function chunks(fixturePath, overrideSource) {
  const src = overrideSource ?? fs.readFileSync(fixturePath, 'utf8');
  const fp = path.basename(fixturePath);
  const parsed = await parseFile(fp, src);
  return buildChunks(fp, src, parsed);
}

const byType = (cs, type) => cs.filter((c) => c.chunkType === type);
const bySymbol = (cs, name) => cs.filter((c) => c.symbolName === name);

// ── Invariants every valid chunk must satisfy ──────────────────────────────
function assertChunkInvariants(cs) {
  for (const c of cs) {
    expect(c.content.trim().length).toBeGreaterThan(0);
    expect(c.startLine).toBeGreaterThan(0);
    expect(c.endLine).toBeGreaterThanOrEqual(c.startLine);
    expect(c.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(typeof c.filePath).toBe('string');
    expect(typeof c.language).toBe('string');
    expect(typeof c.chunkIndex).toBe('number');
  }
}

// ── Small JS function ──────────────────────────────────────────────────────
describe('small JS function', () => {
  let cs;
  beforeAll(async () => { cs = await chunks(path.join(SMALL_FIXTURES, 'sample.js')); });

  test('produces at least one chunk', () => expect(cs.length).toBeGreaterThan(0));
  test('chunk invariants hold', () => assertChunkInvariants(cs));
  test('greet function gets its own chunk', () => expect(bySymbol(cs, 'greet').length).toBeGreaterThan(0));
  test('Calculator class gets its own chunk', () => expect(bySymbol(cs, 'Calculator').length).toBeGreaterThan(0));
  test('chunkIndex is sequential from 0', () => {
    cs.forEach((c, i) => expect(c.chunkIndex).toBe(i));
  });
  test('no empty chunks', () => cs.forEach((c) => expect(c.content.trim()).not.toBe('')));
});

// ── Small Python function ──────────────────────────────────────────────────
describe('small Python function', () => {
  let cs;
  beforeAll(async () => { cs = await chunks(path.join(SMALL_FIXTURES, 'sample.py')); });

  test('produces at least one chunk', () => expect(cs.length).toBeGreaterThan(0));
  test('chunk invariants hold', () => assertChunkInvariants(cs));
  test('language is python', () => cs.forEach((c) => expect(c.language).toBe('python')));
  test('greet function chunk exists', () => expect(bySymbol(cs, 'greet').length).toBeGreaterThan(0));
  test('Calculator class chunk exists', () => expect(bySymbol(cs, 'Calculator').length).toBeGreaterThan(0));
});

// ── Large JS function ──────────────────────────────────────────────────────
describe('large JS function', () => {
  let cs;
  beforeAll(async () => { cs = await chunks(path.join(FIXTURES, 'large.js')); });

  test('chunk invariants hold', () => assertChunkInvariants(cs));

  test('largeFunction is split into multiple sub-chunks', () => {
    expect(bySymbol(cs, 'largeFunction').length).toBeGreaterThan(1);
  });

  test('each sub-chunk is within MAX_CHUNK_LINES', () => {
    for (const c of bySymbol(cs, 'largeFunction')) {
      expect(c.endLine - c.startLine + 1).toBeLessThanOrEqual(60);
    }
  });

  test('sub-chunks overlap (second starts before first ends)', () => {
    const lf = bySymbol(cs, 'largeFunction');
    if (lf.length >= 2) {
      expect(lf[1].startLine).toBeLessThan(lf[0].endLine);
    }
  });

  test('first sub-chunk contains the function signature line', () => {
    const first = bySymbol(cs, 'largeFunction')[0];
    expect(first.content).toMatch(/largeFunction/);
  });

  test('small function is a single chunk', () => {
    expect(bySymbol(cs, 'small').length).toBe(1);
  });

  test('MyService class chunk exists', () => {
    expect(bySymbol(cs, 'MyService').length).toBeGreaterThan(0);
  });
});

// ── Large Python function ──────────────────────────────────────────────────
describe('large Python function', () => {
  let cs;
  beforeAll(async () => { cs = await chunks(path.join(FIXTURES, 'large.py')); });

  test('chunk invariants hold', () => assertChunkInvariants(cs));

  test('large_function is split into multiple sub-chunks', () => {
    expect(bySymbol(cs, 'large_function').length).toBeGreaterThan(1);
  });

  test('each sub-chunk within MAX_CHUNK_LINES', () => {
    for (const c of bySymbol(cs, 'large_function')) {
      expect(c.endLine - c.startLine + 1).toBeLessThanOrEqual(60);
    }
  });

  test('MyService class chunk exists', () => {
    expect(bySymbol(cs, 'MyService').length).toBeGreaterThan(0);
  });
});

// ── Class chunking ─────────────────────────────────────────────────────────
describe('class chunking', () => {
  const src = `
class Animal {
  constructor(name) { this.name = name; }
  speak() { return this.name + ' makes a noise.'; }
}
`.trim();

  test('class gets chunkType=class', async () => {
    const parsed = await parseFile('animal.js', src);
    const cs = buildChunks('animal.js', src, parsed);
    expect(byType(cs, 'class').length).toBeGreaterThan(0);
  });
});

// ── Empty file ─────────────────────────────────────────────────────────────
describe('empty file', () => {
  test('returns empty array for blank source', async () => {
    const parsed = await parseFile('empty.js', '');
    const cs = buildChunks('empty.js', '', parsed);
    expect(cs).toEqual([]);
  });

  test('returns empty array for whitespace-only source', async () => {
    const src = '   \n\n   ';
    const parsed = await parseFile('empty.js', src);
    const cs = buildChunks('empty.js', src, parsed);
    expect(cs).toEqual([]);
  });
});

// ── Syntax error ───────────────────────────────────────────────────────────
describe('syntax error graceful handling', () => {
  test('JS syntax error falls back to sliding-window chunks', async () => {
    const src = 'function ((({{ const x = \nconst y = 1;\nconst z = 2;\nconst w = 3;';
    const parsed = await parseFile('broken.js', src);
    const cs = buildChunks('broken.js', src, parsed);
    // Parser returns no symbols; chunker falls back to sliding window
    expect(cs.every((c) => c.chunkType === 'sliding-window')).toBe(true);
    assertChunkInvariants(cs);
  });

  test('Python syntax error falls back to sliding-window chunks', async () => {
    const src = 'def ((({{:\nx = 1\ny = 2\nz = 3';
    const parsed = await parseFile('broken.py', src);
    const cs = buildChunks('broken.py', src, parsed);
    expect(cs.every((c) => c.chunkType === 'sliding-window')).toBe(true);
    assertChunkInvariants(cs);
  });
});

// ── Content hash stability ─────────────────────────────────────────────────
describe('content hash', () => {
  test('same source produces same hashes', async () => {
    const src = fs.readFileSync(path.join(SMALL_FIXTURES, 'sample.js'), 'utf8');
    const parsed = await parseFile('sample.js', src);
    const cs1 = buildChunks('sample.js', src, parsed);
    const cs2 = buildChunks('sample.js', src, parsed);
    expect(cs1.map((c) => c.contentHash)).toEqual(cs2.map((c) => c.contentHash));
  });

  test('different source produces different hash', async () => {
    const src1 = 'function a() { return 1; }';
    const src2 = 'function a() { return 2; }';
    const [p1, p2] = await Promise.all([parseFile('a.js', src1), parseFile('a.js', src2)]);
    const [cs1, cs2] = [buildChunks('a.js', src1, p1), buildChunks('a.js', src2, p2)];
    const hashes1 = cs1.map((c) => c.contentHash);
    const hashes2 = cs2.map((c) => c.contentHash);
    expect(hashes1).not.toEqual(hashes2);
  });
});

// ── Configurable max chunk size ────────────────────────────────────────────
describe('configurable MAX_CHUNK_LINES', () => {
  test('respects a custom small limit', async () => {
    const src = fs.readFileSync(path.join(FIXTURES, 'large.js'), 'utf8');
    const parsed = await parseFile('large.js', src);
    const cs = buildChunks('large.js', src, parsed, { MAX_CHUNK_LINES: 20, OVERLAP_LINES: 3 });
    for (const c of cs) {
      expect(c.endLine - c.startLine + 1).toBeLessThanOrEqual(20);
    }
  });
});
