const axios = require('axios');

const MAX_RETRIES = 3;
const BASE_DELAY  = 1000; // ms, doubles each attempt

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn) {
  let lastErr;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      if (status === 400 || status === 401 || status === 403) throw err;
      if (attempt < MAX_RETRIES) {
        const retryAfter = err.response?.headers?.['retry-after'];
        const delay = retryAfter
          ? parseFloat(retryAfter) * 1000
          : BASE_DELAY * 2 ** attempt;
        await sleep(delay);
      }
    }
  }
  throw lastErr;
}

async function openaiChat(messages, config) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY environment variable is not set');

  const response = await withRetry(() =>
    axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model:       config.model,
        messages,
        max_tokens:  config.maxTokens,
        temperature: config.temperature,
      },
      {
        headers: {
          Authorization:  `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60_000,
      }
    )
  );

  if (config.metrics && response.data.usage) {
    const {prompt_tokens, completion_tokens, total_tokens} = response.data.usage
    config.metrics.usage = {prompt_tokens, completion_tokens, total_tokens}
  }
  return response.data.choices[0].message.content;
}

// Groq uses the same request/response shape as OpenAI
async function groqChat(messages, config) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY environment variable is not set');

  const response = await withRetry(() =>
    axios.post(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model:       config.model,
        messages,
        max_tokens:  config.maxTokens,
        temperature: config.temperature,
      },
      {
        headers: {
          Authorization:  `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60_000,
      }
    )
  );

  if (config.metrics && response.data.usage) {
    const {prompt_tokens, completion_tokens, total_tokens} = response.data.usage
    config.metrics.usage = {prompt_tokens, completion_tokens, total_tokens}
  }
  return response.data.choices[0].message.content;
}

/**
 * Dispatch to the configured LLM provider.
 *
 * @param {Array<{role:string, content:string}>} messages
 * @param {{ provider:string, model:string, maxTokens:number, temperature:number }} config
 * @returns {Promise<string>}
 */
async function chatCompletion(messages, config) {
  switch (config.provider) {
    case 'openai':
      return openaiChat(messages, config);
    case 'groq':
      return groqChat(messages, config);
    default:
      throw new Error(`Unknown LLM provider: "${config.provider}"`);
  }
}

module.exports = { chatCompletion };
