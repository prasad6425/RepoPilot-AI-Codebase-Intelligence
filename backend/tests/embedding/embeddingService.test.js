/**
 * Embedding pipeline tests.
 *
 * All tests use jest.mock() to replace the real provider and a lightweight
 * in-memory CodeChunk stub so no MongoDB connection is needed.
 */

// ── Mock embeddingProvider before any require of embeddingService ─────────────
jest.mock('../../src/services/embedding/embeddingProvider', () => ({
  embedBatch: jest.fn(),
}));

// ── Minimal CodeChunk stub ────────────────────────────────────────────────────
// Replaces the Mongoose model with a plain in-memory store.
const chunkStore = [];

jest.mock('../../src/models/CodeChunk', () => {
  const store = chunkStore;
  return {
    find: () => ({ select: () => ({ lean: () => ({ cursor: () => store }) }) }),
    bulkWrite: jest.fn(async (ops) => {
      for (const op of ops) {
        const { filter, update } = op.updateOne;
        const chunk = store.find((c) => String(c._id) === String(filter._id));
        if (chunk) Object.assign(chunk, update.$set);
      }
    }),
    countDocuments: jest.fn(async () => store.length),
  };
});

const { embedBatch } = require('../../src/services/embedding/embeddingProvider');
const { embedRepository } = require('../../src/services/embedding/embeddingService');
const { resolveModelConfig, MODELS } = require('../../src/services/embedding/embeddingConfig');

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeChunk(id, content, embedding = [], embeddingModel = '') {
  return { _id: id, content, embedding, embeddingModel };
}

function makeFakeVectors(n, dims) {
  return Array.from({ length: n }, () => Array(dims).fill(0.1));
}

beforeEach(() => {
  chunkStore.length = 0;
  jest.clearAllMocks();
  // Default: EMBEDDING_MODEL resolves to text-embedding-3-small
  process.env.EMBEDDING_MODEL = 'text-embedding-3-small';
});

// ── embeddingConfig ───────────────────────────────────────────────────────────

describe('embeddingConfig', () => {
  test('resolves default model when env var is unset', () => {
    delete process.env.EMBEDDING_MODEL;
    const cfg = resolveModelConfig();
    expect(cfg.name).toBe('text-embedding-3-small');
    expect(cfg.dimensions).toBe(1536);
    expect(cfg.provider).toBe('openai');
  });

  test('resolves text-embedding-3-large correctly', () => {
    process.env.EMBEDDING_MODEL = 'text-embedding-3-large';
    const cfg = resolveModelConfig();
    expect(cfg.dimensions).toBe(3072);
  });

  test('throws on unknown model name', () => {
    process.env.EMBEDDING_MODEL = 'gpt-4-turbo';
    expect(() => resolveModelConfig()).toThrow(/Unknown embedding model/);
  });

  test('all registered models have required fields', () => {
    for (const [name, cfg] of Object.entries(MODELS)) {
      expect(typeof cfg.dimensions).toBe('number');
      expect(cfg.dimensions).toBeGreaterThan(0);
      expect(typeof cfg.provider).toBe('string');
      expect(typeof cfg.maxBatch).toBe('number');
    }
  });
});

// ── embedRepository: basic flow ───────────────────────────────────────────────

describe('embedRepository – basic flow', () => {
  test('embeds all un-embedded chunks and writes vectors back', async () => {
    chunkStore.push(makeChunk('c1', 'def foo(): pass'));
    chunkStore.push(makeChunk('c2', 'def bar(): pass'));

    embedBatch.mockResolvedValue(makeFakeVectors(2, 1536));

    const result = await embedRepository('repo1');

    expect(embedBatch).toHaveBeenCalledTimes(1);
    expect(embedBatch).toHaveBeenCalledWith(
      ['def foo(): pass', 'def bar(): pass'],
      expect.objectContaining({ name: 'text-embedding-3-small', dimensions: 1536 })
    );
    expect(result.embedded).toBe(2);
    expect(result.modelName).toBe('text-embedding-3-small');
    expect(result.dimensions).toBe(1536);

    // Vectors written back to store
    expect(chunkStore[0].embedding).toHaveLength(1536);
    expect(chunkStore[0].embeddingModel).toBe('text-embedding-3-small');
  });

  test('skips chunks that already have embeddings for the current model', async () => {
    // Already embedded
    chunkStore.push(makeChunk('c1', 'def foo(): pass', Array(1536).fill(0.1), 'text-embedding-3-small'));
    // Needs embedding
    chunkStore.push(makeChunk('c2', 'def bar(): pass', [], ''));

    embedBatch.mockResolvedValue(makeFakeVectors(1, 1536));

    const result = await embedRepository('repo1');

    expect(embedBatch).toHaveBeenCalledTimes(1);
    // Only c2 was passed
    expect(embedBatch.mock.calls[0][0]).toEqual(['def bar(): pass']);
    expect(result.embedded).toBe(1);
  });

  test('re-embeds chunks when model changes', async () => {
    // Embedded with old model
    chunkStore.push(makeChunk('c1', 'def foo(): pass', Array(1536).fill(0.1), 'text-embedding-ada-002'));

    process.env.EMBEDDING_MODEL = 'text-embedding-3-small';
    embedBatch.mockResolvedValue(makeFakeVectors(1, 1536));

    await embedRepository('repo1');

    expect(embedBatch).toHaveBeenCalledTimes(1);
    expect(chunkStore[0].embeddingModel).toBe('text-embedding-3-small');
  });

  test('returns embedded=0 and skipped=total when all chunks already embedded', async () => {
    chunkStore.push(makeChunk('c1', 'x', Array(1536).fill(0.1), 'text-embedding-3-small'));
    chunkStore.push(makeChunk('c2', 'y', Array(1536).fill(0.1), 'text-embedding-3-small'));

    const result = await embedRepository('repo1');

    expect(embedBatch).not.toHaveBeenCalled();
    expect(result.embedded).toBe(0);
  });

  test('returns embedded=0 for empty repository', async () => {
    const result = await embedRepository('repo_empty');
    expect(embedBatch).not.toHaveBeenCalled();
    expect(result.embedded).toBe(0);
  });
});

// ── embedRepository: batching ─────────────────────────────────────────────────

describe('embedRepository – batching', () => {
  test('splits chunks into batches of maxBatch', async () => {
    // Override maxBatch to 3 for this test via a small model config override
    // We do this by mocking resolveModelConfig for this describe block
    const { resolveModelConfig: realResolve } = jest.requireActual(
      '../../src/services/embedding/embeddingConfig'
    );

    jest.doMock('../../src/services/embedding/embeddingConfig', () => ({
      ...jest.requireActual('../../src/services/embedding/embeddingConfig'),
      resolveModelConfig: () => ({ name: 'text-embedding-3-small', provider: 'openai', dimensions: 1536, maxBatch: 3 }),
    }));

    // Re-require service with new mock
    jest.resetModules();
    const { embedRepository: embedRepo2 } = require('../../src/services/embedding/embeddingService');
    const { embedBatch: mockBatch } = require('../../src/services/embedding/embeddingProvider');

    for (let i = 0; i < 7; i++) chunkStore.push(makeChunk(`c${i}`, `code ${i}`));
    mockBatch.mockResolvedValue(makeFakeVectors(3, 1536));

    await embedRepo2('repo1');

    // 7 chunks / batch of 3 = 3 calls (3 + 3 + 1)
    expect(mockBatch).toHaveBeenCalledTimes(3);

    // Restore
    jest.resetModules();
  });
});

// ── embedRepository: error handling ──────────────────────────────────────────

describe('embedRepository – error handling', () => {
  test('throws when embedBatch fails', async () => {
    chunkStore.push(makeChunk('c1', 'def foo(): pass'));
    embedBatch.mockRejectedValue(new Error('API timeout'));

    await expect(embedRepository('repo1')).rejects.toThrow('Embedding batch failed');
  });

  test('throws with descriptive message including batch range', async () => {
    chunkStore.push(makeChunk('c1', 'code'));
    embedBatch.mockRejectedValue(new Error('rate limited'));

    await expect(embedRepository('repo1')).rejects.toThrow(/Embedding batch/);
  });
});

// ── onProgress callback ───────────────────────────────────────────────────────

describe('embedRepository – onProgress', () => {
  test('calls onProgress after each batch', async () => {
    chunkStore.push(makeChunk('c1', 'a'));
    chunkStore.push(makeChunk('c2', 'b'));
    embedBatch.mockResolvedValue(makeFakeVectors(2, 1536));

    const progress = jest.fn();
    await embedRepository('repo1', { onProgress: progress });

    expect(progress).toHaveBeenCalledWith(2, 2);
  });
});

test('repairs wrong dimensions and zero vectors, leaving compatible vectors untouched',async()=>{
  const model='text-embedding-3-small'
  chunkStore.push(makeChunk('a','wrong',[1],model),makeChunk('b','zero',Array(1536).fill(0),model),makeChunk('c','valid',Array(1536).fill(.5),model))
  embedBatch.mockResolvedValue(makeFakeVectors(2,1536))
  const result=await embedRepository('repo')
  expect(result.embedded).toBe(2)
  expect(chunkStore[2].embedding[0]).toBe(.5)
  expect(chunkStore[0].embedding.length).toBe(1536)
})
