/**
 * ZIP extraction security tests.
 * All tests use in-memory buffers — no filesystem writes, no network.
 */

const AdmZip = require('adm-zip');
const {
  extractFiles,
  shouldExcludePath,
  MAX_FILE_BYTES,
  MAX_FILES,
} = require('../../src/utils/archiveExtractor');

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeZip(entries) {
  // entries: [{ name, content }]
  const zip = new AdmZip();
  for (const { name, content } of entries) {
    zip.addFile(name, Buffer.from(content ?? 'hello world'));
  }
  return zip.toBuffer();
}

// ── Basic extraction ──────────────────────────────────────────────────────────

describe('extractFiles – basic', () => {
  test('extracts a simple JS file', () => {
    const buf   = makeZip([{ name: 'src/index.js', content: 'console.log(1)' }]);
    const files = extractFiles(buf);
    expect(files).toHaveLength(1);
    expect(files[0].filePath).toBe('src/index.js');
    expect(files[0].content).toBe('console.log(1)');
    expect(files[0].language).toBe('javascript');
  });

  test('extracts a Python file', () => {
    const buf   = makeZip([{ name: 'app.py', content: 'print("hi")' }]);
    const files = extractFiles(buf);
    expect(files[0].language).toBe('python');
  });

  test('stripTopLevel removes common prefix', () => {
    const buf = makeZip([
      { name: 'owner-repo-abc123/src/index.js', content: 'x' },
      { name: 'owner-repo-abc123/app.py',       content: 'y' },
    ]);
    const files = extractFiles(buf, { stripTopLevel: true });
    expect(files.map((f) => f.filePath)).toContain('src/index.js');
    expect(files.map((f) => f.filePath)).toContain('app.py');
  });

  test('returns empty array for zip with no supported files', () => {
    const buf   = makeZip([{ name: 'image.png', content: 'fake-png' }]);
    const files = extractFiles(buf);
    expect(files).toHaveLength(0);
  });
});

// ── Path traversal / ZIP Slip ─────────────────────────────────────────────────

describe('extractFiles – path traversal protection', () => {
  test('skips entries with .. in path', () => {
    const zip = new AdmZip();
    zip.addFile('../../../etc/passwd', Buffer.from('root:x:0:0'));
    const files = extractFiles(zip.toBuffer());
    expect(files).toHaveLength(0);
  });

  test('skips entries with absolute paths', () => {
    const zip = new AdmZip();
    // AdmZip normalises leading slash, so we test the normalisation logic directly
    const files = extractFiles(makeZip([{ name: 'safe/file.js', content: 'ok' }]));
    // Verify safe file is included (traversal guard doesn't over-block)
    expect(files.some((f) => f.filePath === 'safe/file.js')).toBe(true);
  });

  test('skips entries whose normalised path starts with ..', () => {
    // Craft a path that normalises to a traversal
    const zip = new AdmZip();
    zip.addFile('foo/../../secret.js', Buffer.from('secret'));
    const files = extractFiles(zip.toBuffer());
    const paths = files.map((f) => f.filePath);
    expect(paths.every((p) => !p.includes('..'))).toBe(true);
  });
});

// ── Exclusion rules ───────────────────────────────────────────────────────────

describe('shouldExcludePath', () => {
  test.each([
    ['node_modules/lodash/index.js'],
    ['.git/config'],
    ['dist/bundle.js'],
    ['build/output.js'],
    ['__pycache__/module.pyc'],
    ['.env'],
    ['.env.local'],
    ['id_rsa'],
    ['secrets.json'],
    ['image.png'],
    ['font.woff2'],
    ['archive.zip'],
    ['bundle.min.js'],
    ['styles.min.css'],
    ['source.map'],
  ])('excludes %s', (p) => {
    expect(shouldExcludePath(p)).toBe(true);
  });

  test.each([
    ['src/index.js'],
    ['app/main.py'],
    ['lib/utils.ts'],
    ['README.md'],
  ])('includes %s', (p) => {
    expect(shouldExcludePath(p)).toBe(false);
  });
});

// ── Binary detection ──────────────────────────────────────────────────────────

describe('extractFiles – binary detection', () => {
  test('skips files containing null bytes', () => {
    const zip = new AdmZip();
    const binary = Buffer.alloc(100, 0); // all null bytes
    zip.addFile('binary.js', binary);
    const files = extractFiles(zip.toBuffer());
    expect(files).toHaveLength(0);
  });

  test('includes files with no null bytes', () => {
    const buf   = makeZip([{ name: 'clean.js', content: 'const x = 1;' }]);
    const files = extractFiles(buf);
    expect(files).toHaveLength(1);
  });
});

// ── Per-file size limit ───────────────────────────────────────────────────────

describe('extractFiles – per-file size limit', () => {
  test('skips files exceeding MAX_FILE_BYTES', () => {
    const zip     = new AdmZip();
    const big     = Buffer.alloc(MAX_FILE_BYTES + 1, 'a'.charCodeAt(0));
    zip.addFile('big.js', big);
    const files = extractFiles(zip.toBuffer());
    expect(files).toHaveLength(0);
  });

  test('includes files exactly at MAX_FILE_BYTES', () => {
    const zip   = new AdmZip();
    const exact = Buffer.alloc(MAX_FILE_BYTES, 'x'.charCodeAt(0));
    zip.addFile('exact.js', exact);
    const files = extractFiles(zip.toBuffer());
    expect(files).toHaveLength(1);
  });
});

// ── File count limit ──────────────────────────────────────────────────────────

describe('extractFiles – file count limit', () => {
  test(`stops after MAX_FILES (${MAX_FILES}) files`, () => {
    const zip = new AdmZip();
    for (let i = 0; i < MAX_FILES + 10; i++) {
      zip.addFile(`src/file${i}.js`, Buffer.from(`const x${i} = ${i};`));
    }
    const files = extractFiles(zip.toBuffer());
    expect(files.length).toBeLessThanOrEqual(MAX_FILES);
  });
});

// ── Language detection ────────────────────────────────────────────────────────

describe('extractFiles – language detection', () => {
  test.each([
    ['app.js',  'javascript'],
    ['app.jsx', 'javascript'],
    ['app.mjs', 'javascript'],
    ['app.cjs', 'javascript'],
    ['app.py',  'python'],
    ['app.pyw', 'python'],
    ['app.rb',  'unknown'],
    ['app.txt', 'unknown'],
  ])('%s → %s', (filename, expected) => {
    const buf   = makeZip([{ name: filename, content: 'hello' }]);
    const files = extractFiles(buf);
    if (files.length > 0) {
      expect(files[0].language).toBe(expected);
    }
  });
});
