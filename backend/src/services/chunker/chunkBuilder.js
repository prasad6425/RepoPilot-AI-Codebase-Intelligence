const crypto = require('crypto');
const DEFAULTS = require('./chunkingConfig');

/**
 * RawChunk (before DB persistence):
 * {
 *   filePath    : string,
 *   language    : string,
 *   content     : string,
 *   startLine   : number,   // 1-based, inclusive
 *   endLine     : number,   // 1-based, inclusive
 *   chunkType   : 'function' | 'class' | 'import-block' | 'file-header' | 'sliding-window',
 *   symbolName  : string,
 *   chunkIndex  : number,   // assigned by buildChunks()
 *   contentHash : string,   // SHA-256 hex
 * }
 */

/**
 * Build all chunks for a single file.
 *
 * @param {string}       filePath
 * @param {string}       source      Raw file text
 * @param {ParseResult}  parseResult Output from parserRegistry.parseFile()
 * @param {object}       [cfg]       Override defaults from chunkingConfig
 * @returns {RawChunk[]}
 */
function buildChunks(filePath, source, parseResult, cfg = {}) {
  const MAX_CHUNK_LINES = cfg.MAX_CHUNK_LINES ?? DEFAULTS.MAX_CHUNK_LINES;
  const OVERLAP_LINES   = cfg.OVERLAP_LINES   ?? DEFAULTS.OVERLAP_LINES;
  const MIN_CHUNK_LINES = cfg.MIN_CHUNK_LINES ?? DEFAULTS.MIN_CHUNK_LINES;
  const IMPORT_BLOCK_MAX = cfg.IMPORT_BLOCK_MAX ?? DEFAULTS.IMPORT_BLOCK_MAX;
  const config = { MAX_CHUNK_LINES, OVERLAP_LINES, MIN_CHUNK_LINES, IMPORT_BLOCK_MAX };
  const lines = source.split('\n');

  if (lines.length === 0 || source.trim() === '') return [];

  const { language, symbols } = parseResult;

  // ── 1. Separate top-level symbols from imports/exports ───────────────────
  const structural = symbols.filter((s) => s.kind === 'function' || s.kind === 'class');
  const importSymbols = symbols.filter((s) => s.kind === 'import' || s.kind === 'export');

  const chunks = [];

  // ── 2. Import / export block ─────────────────────────────────────────────
  if (importSymbols.length > 0) {
    const minLine = Math.min(...importSymbols.map((s) => s.startLine));
    const maxLine = Math.min(
      Math.max(...importSymbols.map((s) => s.endLine)),
      minLine + config.IMPORT_BLOCK_MAX - 1,
      minLine + config.MAX_CHUNK_LINES - 1
    );
    const content = sliceLines(lines, minLine, maxLine);
    if (content.trim()) {
      chunks.push(makeChunk(filePath, language, content, minLine, maxLine, 'import-block', ''));
    }
  }

  // ── 3. File header (lines before first structural symbol) ────────────────
  if (structural.length > 0) {
    const firstSymbolLine = Math.min(...structural.map((s) => s.startLine));
    if (firstSymbolLine > 1) {
      const headerContent = sliceLines(lines, 1, firstSymbolLine - 1);
      if (headerContent.trim().length >= config.MIN_CHUNK_LINES) {
        chunks.push(makeChunk(filePath, language, headerContent, 1, firstSymbolLine - 1, 'file-header', ''));
      }
    }
  }

  // ── 4. One chunk per top-level function / class ───────────────────────────
  //    Large symbols are split into overlapping sub-chunks.
  for (const sym of structural) {
    const symLines = sym.endLine - sym.startLine + 1;

    if (symLines <= config.MAX_CHUNK_LINES) {
      const content = sliceLines(lines, sym.startLine, sym.endLine);
      if (content.trim()) {
        chunks.push(makeChunk(filePath, language, content, sym.startLine, sym.endLine, sym.kind, sym.name));
      }
    } else {
      // Split into overlapping windows, each anchored to the symbol's start
      // so the function/class signature is always in the first sub-chunk.
      const subChunks = splitLargeSymbol(lines, sym, config, filePath, language);
      chunks.push(...subChunks);
    }
  }

  // ── 5. Sliding-window fallback for files with no structural symbols ───────
  if (structural.length === 0 && importSymbols.length === 0) {
    const windowChunks = slidingWindow(lines, filePath, language, config);
    chunks.push(...windowChunks);
  }

  // ── 6. Assign sequential chunkIndex, filter empties ──────────────────────
  // Include bootstrap and route statements outside declarations.
  const covered = new Uint8Array(lines.length)
  for (const chunk of chunks) covered.fill(1,chunk.startLine-1,chunk.endLine)
  for (let start=0; start<lines.length;) {
    if (covered[start]) { start++; continue }
    let stop=start+1
    while (stop<lines.length && !covered[stop] && stop-start<MAX_CHUNK_LINES) stop++
    const text=lines.slice(start,stop).join('\n')
    if(text.trim()) chunks.push(makeChunk(filePath,language,text,start+1,stop,'sliding-window',''))
    start=stop
  }
  return chunks
    .filter((c) => c.content.trim().length > 0)
    .map((c, i) => ({ ...c, chunkIndex: i }));
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Extract lines[startLine-1 .. endLine-1] (1-based, inclusive) */
function sliceLines(lines, startLine, endLine) {
  return lines.slice(startLine - 1, endLine).join('\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function makeChunk(filePath, language, content, startLine, endLine, chunkType, symbolName) {
  return { filePath, language, content, startLine, endLine, chunkType, symbolName, contentHash: sha256(content) };
}

/**
 * Split a symbol that exceeds MAX_CHUNK_LINES into overlapping sub-chunks.
 *
 * Strategy:
 *  - Sub-chunk 0: lines [sym.startLine .. sym.startLine + MAX - 1]
 *    Always contains the signature, so the LLM knows what function/class it is.
 *  - Sub-chunk N+1: starts OVERLAP_LINES before the previous chunk ended,
 *    giving the model context across the boundary.
 *  - The final sub-chunk always ends exactly at sym.endLine.
 */
function splitLargeSymbol(lines, sym, config, filePath, language) {
  const result = [];
  const step = config.MAX_CHUNK_LINES - config.OVERLAP_LINES;
  let start = sym.startLine;

  while (start <= sym.endLine) {
    const end = Math.min(start + config.MAX_CHUNK_LINES - 1, sym.endLine);
    const content = sliceLines(lines, start, end);

    if (content.trim()) {
      result.push(makeChunk(filePath, language, content, start, end, sym.kind, sym.name));
    }

    if (end >= sym.endLine) break;
    start = end - config.OVERLAP_LINES + 1;
  }

  return result;
}

/**
 * Sliding-window chunker for files with no parseable symbols
 * (e.g. config files, unknown languages, or parse failures).
 */
function slidingWindow(lines, filePath, language, config) {
  const result = [];
  const step = config.MAX_CHUNK_LINES - config.OVERLAP_LINES;
  let start = 1;

  while (start <= lines.length) {
    const end = Math.min(start + config.MAX_CHUNK_LINES - 1, lines.length);
    const content = sliceLines(lines, start, end);

    if (content.trim().length >= config.MIN_CHUNK_LINES) {
      result.push(makeChunk(filePath, language, content, start, end, 'sliding-window', ''));
    }

    if (end >= lines.length) break;
    start = end - config.OVERLAP_LINES + 1;
  }

  return result;
}

module.exports = { buildChunks };
