const axios = require('axios');

// ── Retry configuration ───────────────────────────────────────────────────────
const MAX_RETRIES = 4;
const BASE_DELAY_MS = 500; // doubles each attempt: 500 → 1000 → 2000 → 4000

/**
 * Sleep for `ms` milliseconds.
 * @param {number} ms
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Retry wrapper with exponential back-off.
 * Retries on network errors and HTTP 429 / 5xx responses.
 *
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function withRetry(fn) {
  let lastErr;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;

      // Do not retry on auth errors or bad requests
      if (status === 401 || status === 400) throw err;

      if (attempt < MAX_RETRIES) {
        // Honour Retry-After header when present (rate-limit response)
        const retryAfter = err.response?.headers?.['retry-after'];
        const delay = retryAfter
          ? parseFloat(retryAfter) * 1000
          : BASE_DELAY_MS * 2 ** attempt;
        await sleep(delay);
      }
    }
  }
  throw lastErr;
}

// ── OpenAI provider ───────────────────────────────────────────────────────────

/**
 * Call the OpenAI Embeddings API for a batch of texts.
 *
 * @param {string[]} texts      Array of strings to embed (max 2048 per call)
 * @param {string}   modelName  e.g. 'text-embedding-3-small'
 * @returns {Promise<number[][]>}  Array of float vectors, same order as input
 */
async function openaiEmbed(texts, modelName) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY environment variable is not set');

  const response = await withRetry(() =>
    axios.post(
      'https://api.openai.com/v1/embeddings',
      { model: modelName, input: texts, encoding_format: 'float' },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60_000,
      }
    )
  );

  // OpenAI returns data sorted by index field — sort defensively
  const sorted = response.data.data.sort((a, b) => a.index - b.index);
  if (response.data.model !== modelName || sorted.length !== texts.length || sorted.some((d,i) => d.index !== i)) {
    throw new Error('Incompatible embedding response')
  }
  return sorted.map((d) => d.embedding);
}

// ── Provider dispatch ─────────────────────────────────────────────────────────

/**
 * Embed a batch of texts using the configured provider.
 *
 * @param {string[]} texts
 * @param {{ provider: string, name: string }} modelConfig
 * @returns {Promise<number[][]>}
 */
async function embedBatch(texts, modelConfig) {
  if (texts.length === 0) return [];

  switch (modelConfig.provider) {
    case 'openai':
      return openaiEmbed(texts, modelConfig.name);
    default:
      throw new Error(`Unknown embedding provider: "${modelConfig.provider}"`);
  }
}

module.exports = { embedBatch };
