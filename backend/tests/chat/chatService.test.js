/**
 * Chat service tests — all external dependencies mocked.
 * Tests the RAG orchestration, citation extraction, and prompt assembly
 * without hitting MongoDB, the embedding API, or the LLM API.
 */

// ── Mock retrieval services ───────────────────────────────────────────────────

jest.mock('../../src/services/retrieval/bm25Service',   () => ({ keywordSearch: jest.fn() }));
jest.mock('../../src/services/retrieval/vectorService', () => ({ vectorSearch:  jest.fn() }));
jest.mock('../../src/services/llm/llmProvider',         () => ({ chatCompletion: jest.fn() }));

const { keywordSearch }  = require('../../src/services/retrieval/bm25Service');
const { vectorSearch }   = require('../../src/services/retrieval/vectorService');
const { chatCompletion } = require('../../src/services/llm/llmProvider');
const { askQuestion }    = require('../../src/services/chat/chatService');

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeChunk(id, filePath, startLine, endLine, content = `code in ${filePath}`) {
  return { chunkId: id, filePath, startLine, endLine, content, rank: 0, score: 1, source: 'keyword' };
}

const CHUNK_A = makeChunk('c1', 'src/auth.js',   1,  30, 'function login() { /* auth logic */ }');
const CHUNK_B = makeChunk('c2', 'src/utils.js', 10,  25, 'function hash(pw) { return bcrypt.hash(pw, 12); }');
const CHUNK_C = makeChunk('c3', 'src/db.js',     5,  15, 'const conn = mongoose.connect(uri);');

beforeEach(() => {
  jest.clearAllMocks();
  keywordSearch.mockResolvedValue([CHUNK_A, CHUNK_B]);
  vectorSearch.mockResolvedValue([CHUNK_B, CHUNK_C]);
  chatCompletion.mockResolvedValue(
    'The login function is in [src/auth.js:1-30]. Hashing is done in [src/utils.js:10-25].'
  );
});

// ── Basic flow ────────────────────────────────────────────────────────────────

describe('askQuestion – basic flow', () => {
  test('calls both keyword and vector search', async () => {
    await askQuestion('how does login work?', 'repo1');
    expect(keywordSearch).toHaveBeenCalledWith('how does login work?', 'repo1', expect.any(Object));
    expect(vectorSearch).toHaveBeenCalledWith('how does login work?', 'repo1', expect.any(Object));
  });

  test('calls chatCompletion with a messages array', async () => {
    await askQuestion('how does login work?', 'repo1');
    expect(chatCompletion).toHaveBeenCalledTimes(1);
    const [messages] = chatCompletion.mock.calls[0];
    expect(Array.isArray(messages)).toBe(true);
    expect(messages[0].role).toBe('system');
  });

  test('returns the LLM answer string', async () => {
    const { answer } = await askQuestion('how does login work?', 'repo1');
    expect(typeof answer).toBe('string');
    expect(answer.length).toBeGreaterThan(0);
  });

  test('returns degraded=false when vector search succeeds', async () => {
    const { degraded } = await askQuestion('q', 'repo1');
    expect(degraded).toBe(false);
  });
});

// ── Degraded mode ─────────────────────────────────────────────────────────────

describe('askQuestion – degraded mode', () => {
  test('returns degraded=true when vector search fails', async () => {
    vectorSearch.mockRejectedValue(new Error('Atlas vector index not ready'));
    const { degraded } = await askQuestion('q', 'repo1');
    expect(degraded).toBe(true);
  });

  test('still returns an answer in degraded mode (keyword-only fallback)', async () => {
    vectorSearch.mockRejectedValue(new Error('timeout'));
    chatCompletion.mockResolvedValue('Answer from keyword only.');
    const { answer } = await askQuestion('q', 'repo1');
    expect(answer).toBe('Answer from keyword only.');
  });

  test('still calls chatCompletion in degraded mode', async () => {
    vectorSearch.mockRejectedValue(new Error('timeout'));
    await askQuestion('q', 'repo1');
    expect(chatCompletion).toHaveBeenCalledTimes(1);
  });
});

// ── Citation extraction ───────────────────────────────────────────────────────

describe('askQuestion – citation extraction', () => {
  test('extracts citations matching retrieved chunks', async () => {
    const { citations } = await askQuestion('how does login work?', 'repo1');
    expect(citations.length).toBeGreaterThan(0);
    expect(citations.every((c) => c.filePath && c.startLine && c.endLine)).toBe(true);
  });

  test('citation filePaths are from actual retrieved chunks only', async () => {
    const { citations } = await askQuestion('how does login work?', 'repo1');
    const validPaths = new Set([CHUNK_A.filePath, CHUNK_B.filePath, CHUNK_C.filePath]);
    for (const c of citations) {
      expect(validPaths.has(c.filePath)).toBe(true);
    }
  });

  test('does not invent citations not present in retrieved chunks', async () => {
    chatCompletion.mockResolvedValue(
      'See [invented/file.js:1-100] for details.'
    );
    const { citations } = await askQuestion('q', 'repo1');
    // 'invented/file.js' is not in any chunk — should not appear
    expect(citations.every((c) => c.filePath !== 'invented/file.js')).toBe(true);
  });

  test('falls back to top-3 implicit citations when model cites nothing', async () => {
    chatCompletion.mockResolvedValue('Here is a general answer with no citations.');
    const { citations } = await askQuestion('q', 'repo1');
    // Should surface up to 3 implicit citations from retrieved chunks
    expect(citations.length).toBeGreaterThan(0);
    expect(citations.length).toBeLessThanOrEqual(3);
  });

  test('each citation has chunkId, filePath, startLine, endLine', async () => {
    const { citations } = await askQuestion('q', 'repo1');
    for (const c of citations) {
      expect(c).toHaveProperty('chunkId');
      expect(c).toHaveProperty('filePath');
      expect(typeof c.startLine).toBe('number');
      expect(typeof c.endLine).toBe('number');
    }
  });
});

// ── Prompt assembly ───────────────────────────────────────────────────────────

describe('askQuestion – prompt assembly', () => {
  test('system prompt is the first message', async () => {
    await askQuestion('q', 'repo1');
    const [messages] = chatCompletion.mock.calls[0];
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toMatch(/SAFETY RULES/);
  });

  test('user question appears in the last message', async () => {
    await askQuestion('what is the db connection?', 'repo1');
    const [messages] = chatCompletion.mock.calls[0];
    const last = messages[messages.length - 1];
    expect(last.role).toBe('user');
    expect(last.content).toContain('what is the db connection?');
  });

  test('context block contains retrieved file paths', async () => {
    await askQuestion('q', 'repo1');
    const [messages] = chatCompletion.mock.calls[0];
    const userMsg = messages[messages.length - 1].content;
    expect(userMsg).toContain('src/auth.js');
  });

  test('history is included in messages', async () => {
    const history = [
      { role: 'user',      content: 'previous question' },
      { role: 'assistant', content: 'previous answer'   },
    ];
    await askQuestion('follow-up question', 'repo1', history);
    const [messages] = chatCompletion.mock.calls[0];
    const roles = messages.map((m) => m.role);
    expect(roles).toContain('user');
    expect(roles).toContain('assistant');
  });

  test('history is trimmed to MAX_HISTORY_TURNS pairs', async () => {
    // Build 20 turn pairs (40 messages) — should be trimmed to 6 pairs (12 messages)
    const history = [];
    for (let i = 0; i < 20; i++) {
      history.push({ role: 'user',      content: `q${i}` });
      history.push({ role: 'assistant', content: `a${i}` });
    }
    await askQuestion('final question', 'repo1', history);
    const [messages] = chatCompletion.mock.calls[0];
    // system + up to 12 history + 1 user = max 14
    expect(messages.length).toBeLessThanOrEqual(14);
  });

  test('no context block when both retrievers return empty', async () => {
    keywordSearch.mockResolvedValue([]);
    vectorSearch.mockResolvedValue([]);
    await askQuestion('q', 'repo1');
    const [messages] = chatCompletion.mock.calls[0];
    const userMsg = messages[messages.length - 1].content;
    // No <context> tags when there are no chunks
    expect(userMsg).not.toContain('<context');
  });
});

// ── LLM error propagation ─────────────────────────────────────────────────────

describe('askQuestion – LLM error handling', () => {
  test('throws when chatCompletion fails', async () => {
    chatCompletion.mockRejectedValue(new Error('rate limited'));
    await expect(askQuestion('q', 'repo1')).rejects.toThrow('rate limited');
  });
});
