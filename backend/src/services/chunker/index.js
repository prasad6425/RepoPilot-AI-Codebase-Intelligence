const { parseFile } = require('../parsers/parserRegistry');
const { buildChunks } = require('./chunkBuilder');
const { persistChunks } = require('./chunkPersistence');

/**
 * Parse, chunk, and persist a single source file.
 *
 * @param {object} opts
 * @param {mongoose.Types.ObjectId} opts.repositoryId
 * @param {mongoose.Types.ObjectId} opts.fileId
 * @param {string}                  opts.filePath
 * @param {string}                  opts.source
 * @param {object}                  [opts.chunkingConfig]  Override defaults
 * @returns {Promise<{ chunkCount: number, parseError: string|null }>}
 */
async function chunkAndPersistFile({ repositoryId, fileId, filePath, source, chunkingConfig }) {
  const parseResult = await parseFile(filePath, source);
  const rawChunks = buildChunks(filePath, source, parseResult, chunkingConfig);
  const {chunkCount,reused} = await persistChunks(repositoryId, fileId, rawChunks);
  return { chunkCount,reused, parseError: parseResult.error };
}

module.exports = { chunkAndPersistFile };
