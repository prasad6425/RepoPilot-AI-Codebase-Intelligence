const path = require('path');
const jsParser = require('./javascriptParser');
const pyParser = require('./pythonParser');

/** extension → parser instance */
const REGISTRY = {
  '.js': jsParser,
  '.jsx': jsParser,
  '.ts': jsParser,
  '.tsx': jsParser,
  '.mjs': jsParser,
  '.cjs': jsParser,
  '.py': pyParser,
};

/**
 * Parse a source file.
 * Never throws — syntax errors are returned inside result.error.
 *
 * @param {string} filePath  Relative or absolute path (used for extension detection)
 * @param {string} source    Raw file contents
 * @returns {Promise<ParseResult>}
 */
async function parseFile(filePath, source) {
  const ext = path.extname(filePath).toLowerCase();
  const parser = REGISTRY[ext];

  if (!parser) {
    return { language: 'unknown', filePath, symbols: [], error: null };
  }

  try {
    return await parser.parse(filePath, source);
  } catch (err) {
    // Defensive: parsers should never throw, but guard anyway
    return { language: parser.language, filePath, symbols: [], error: err.message };
  }
}

/**
 * Register a new language parser at runtime.
 * @param {string[]} extensions  e.g. ['.rb']
 * @param {BaseParser} parser
 */
function registerParser(extensions, parser) {
  for (const ext of extensions) {
    REGISTRY[ext.toLowerCase()] = parser;
  }
}

module.exports = { parseFile, registerParser };
