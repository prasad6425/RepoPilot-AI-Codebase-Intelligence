const path = require('path');
const fs = require('fs');
const { parseFile } = require('../../src/services/parsers/parserRegistry');

const FIXTURES = path.join(__dirname, 'fixtures');
const jsSrc = fs.readFileSync(path.join(FIXTURES, 'sample.js'), 'utf8');
const pySrc = fs.readFileSync(path.join(FIXTURES, 'sample.py'), 'utf8');

// ── Helpers ────────────────────────────────────────────────────────────────
const byKind = (symbols, kind) => symbols.filter((s) => s.kind === kind);
const names = (symbols) => symbols.map((s) => s.name);

// ── JavaScript ─────────────────────────────────────────────────────────────
describe('JavaScript parser', () => {
  let result;
  beforeAll(async () => {
    result = await parseFile('sample.js', jsSrc);
  });

  test('language is javascript', () => expect(result.language).toBe('javascript'));
  test('no error', () => expect(result.error).toBeNull());

  test('extracts named function', () => {
    expect(names(byKind(result.symbols, 'function'))).toContain('greet');
  });

  test('extracts arrow function', () => {
    expect(names(byKind(result.symbols, 'function'))).toContain('add');
  });

  test('extracts class', () => {
    expect(names(byKind(result.symbols, 'class'))).toContain('Calculator');
  });

  test('extracts class method', () => {
    expect(names(byKind(result.symbols, 'function'))).toContain('multiply');
  });

  test('extracts imports', () => {
    const importNames = names(byKind(result.symbols, 'import'));
    expect(importNames).toContain('fs');
    expect(importNames).toContain('fs/promises');
  });

  test('extracts exports', () => {
    const exportNames = names(byKind(result.symbols, 'export'));
    expect(exportNames.length).toBeGreaterThan(0);
  });

  test('symbols have valid line numbers', () => {
    for (const sym of result.symbols) {
      expect(sym.startLine).toBeGreaterThan(0);
      expect(sym.endLine).toBeGreaterThanOrEqual(sym.startLine);
    }
  });
});

// ── JavaScript syntax error ────────────────────────────────────────────────
describe('JavaScript parser – syntax error', () => {
  test('returns error string, does not throw', async () => {
    const result = await parseFile('bad.js', 'function ((({{');
    expect(result.error).not.toBeNull();
    expect(result.symbols).toEqual([]);
  });
});

// ── Python ─────────────────────────────────────────────────────────────────
describe('Python parser', () => {
  let result;
  beforeAll(async () => {
    result = await parseFile('sample.py', pySrc);
  });

  test('language is python', () => expect(result.language).toBe('python'));
  test('no error', () => expect(result.error).toBeNull());

  test('extracts regular function', () => {
    expect(names(byKind(result.symbols, 'function'))).toContain('greet');
  });

  test('extracts async function', () => {
    expect(names(byKind(result.symbols, 'function'))).toContain('fetch_data');
  });

  test('extracts class', () => {
    expect(names(byKind(result.symbols, 'class'))).toContain('Calculator');
  });

  test('extracts methods inside class', () => {
    const fnNames = names(byKind(result.symbols, 'function'));
    expect(fnNames).toContain('multiply');
    expect(fnNames).toContain('add');
  });

  test('extracts imports', () => {
    const importNames = names(byKind(result.symbols, 'import'));
    expect(importNames).toContain('os');
    expect(importNames).toContain('pathlib.Path');
  });

  test('symbols have valid line numbers', () => {
    for (const sym of result.symbols) {
      expect(sym.startLine).toBeGreaterThan(0);
      expect(sym.endLine).toBeGreaterThanOrEqual(sym.startLine);
    }
  });
});

// ── Python syntax error ────────────────────────────────────────────────────
describe('Python parser – syntax error', () => {
  test('returns error string, does not throw', async () => {
    const result = await parseFile('bad.py', 'def ((({{:');
    expect(result.error).not.toBeNull();
    expect(result.symbols).toEqual([]);
  });
});

// ── Registry ───────────────────────────────────────────────────────────────
describe('Parser registry', () => {
  test('returns unknown for unsupported extension', async () => {
    const result = await parseFile('file.rb', 'puts "hello"');
    expect(result.language).toBe('unknown');
    expect(result.error).toBeNull();
  });

  test('routes .jsx to javascript parser', async () => {
    const result = await parseFile('comp.jsx', 'export default function App() {}');
    expect(result.language).toBe('javascript');
    expect(result.error).toBeNull();
  });

  test('routes .ts to javascript parser', async () => {
    const result = await parseFile('util.ts', 'export const x: number = 1;');
    expect(result.language).toBe('javascript');
    expect(result.error).toBeNull();
  });
});
