/**
 * Base class every language parser must extend.
 *
 * parse(filePath, source) must resolve with a ParseResult:
 * {
 *   language : string,
 *   filePath : string,
 *   symbols  : Symbol[],
 *   error    : string | null   // non-null on syntax error; never throws
 * }
 *
 * Symbol:
 * {
 *   kind      : 'function' | 'class' | 'import' | 'export',
 *   name      : string,
 *   startLine : number,
 *   endLine   : number,
 * }
 */
class BaseParser {
  /** @returns {string} lowercase language name */
  get language() {
    throw new Error('language getter not implemented');
  }

  /**
   * @param {string} filePath
   * @param {string} source
   * @returns {Promise<ParseResult>}
   */
  // eslint-disable-next-line no-unused-vars
  async parse(filePath, source) {
    throw new Error('parse() not implemented');
  }

  /** Convenience: build a successful result */
  _ok(filePath, symbols) {
    return { language: this.language, filePath, symbols, error: null };
  }

  /** Convenience: build a graceful-error result */
  _err(filePath, message) {
    return { language: this.language, filePath, symbols: [], error: message };
  }
}

module.exports = BaseParser;
