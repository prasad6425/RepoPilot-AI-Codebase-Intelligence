/**
 * Embedding model registry.
 *
 * dimensions: the exact output vector size published by the provider.
 * provider  : which client implementation to use.
 * maxBatch  : maximum texts per API call (provider limit).
 *
 * To add a new model: add an entry here and implement its provider in
 * embeddingProvider.js.  Nothing else needs to change.
 */
const MODELS = {
  // ── OpenAI ──────────────────────────────────────────────────────────────
  'text-embedding-3-small': { provider: 'openai', dimensions: 1536, maxBatch: 2048 },
  'text-embedding-3-large': { provider: 'openai', dimensions: 3072, maxBatch: 2048 },
  'text-embedding-ada-002': { provider: 'openai', dimensions: 1536, maxBatch: 2048 },
};

const DEFAULT_MODEL = 'text-embedding-3-small';

/**
 * Resolve the active model config from the environment, falling back to the
 * default.  Throws if the env var names an unknown model so misconfiguration
 * is caught at startup rather than silently at embed time.
 */
function resolveModelConfig() {
  const name = (process.env.EMBEDDING_MODEL || DEFAULT_MODEL).trim();
  const cfg = MODELS[name];
  if (!Object.hasOwn(MODELS,name)) {
    throw new Error(
      `Unknown embedding model "${name}". Valid options: ${Object.keys(MODELS).join(', ')}`
    );
  }
  return { name, ...cfg };
}

module.exports = { MODELS, DEFAULT_MODEL, resolveModelConfig };
