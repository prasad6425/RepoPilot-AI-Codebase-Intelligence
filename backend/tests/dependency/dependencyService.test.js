/**
 * Dependency service tests — all MongoDB models are mocked.
 * Tests import extraction, path resolution, external-package filtering,
 * isolated-node inclusion, and statistics.
 */

jest.mock('../../src/models/RepoFile',  () => ({ find: jest.fn() }));
jest.mock('../../src/models/CodeChunk', () => ({ find: jest.fn() }));

const RepoFile  = require('../../src/models/RepoFile');
const CodeChunk = require('../../src/models/CodeChunk');
const { buildDependencyGraph } = require('../../src/services/dependency/dependencyService');

// ── Helpers ───────────────────────────────────────────────────────────────────

function mockFiles(files) {
  RepoFile.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(files) }) });
}

function mockChunks(chunks) {
  CodeChunk.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(chunks) }) });
}

function makeFile(filePath, language = 'python') {
  return { filePath, language };
}

function makeChunk(filePath, content, chunkType = 'import-block', language = 'python') {
  return { filePath, content, chunkType, language };
}

beforeEach(() => jest.clearAllMocks());

// ── Empty repository ──────────────────────────────────────────────────────────

describe('empty repository', () => {
  test('returns empty nodes, edges, and zero statistics', async () => {
    mockFiles([]);
    mockChunks([]);
    const result = await buildDependencyGraph('repo1');
    expect(result.nodes).toEqual([]);
    expect(result.edges).toEqual([]);
    expect(result.statistics.totalFiles).toBe(0);
    expect(result.statistics.totalDependencies).toBe(0);
  });
});

// ── All files appear as nodes ─────────────────────────────────────────────────

describe('all files as nodes', () => {
  test('isolated files still appear as nodes', async () => {
    mockFiles([
      makeFile('app.py'),
      makeFile('styles.py'),
      makeFile('requirements.txt', 'unknown'),
    ]);
    mockChunks([
      makeChunk('app.py', '# no imports here', 'sliding-window'),
    ]);
    const { nodes } = await buildDependencyGraph('repo1');
    expect(nodes.length).toBe(3);
    const paths = nodes.map((n) => n.filePath);
    expect(paths).toContain('app.py');
    expect(paths).toContain('styles.py');
    expect(paths).toContain('requirements.txt');
  });

  test('isolated nodes have isolated=true', async () => {
    mockFiles([makeFile('app.py'), makeFile('styles.py')]);
    mockChunks([makeChunk('app.py', '# no imports', 'sliding-window')]);
    const { nodes } = await buildDependencyGraph('repo1');
    expect(nodes.every((n) => n.isolated)).toBe(true);
  });
});

// ── Python import resolution ──────────────────────────────────────────────────

describe('Python – local import resolution', () => {
  test('resolves "from predict import run" to predict.py', async () => {
    mockFiles([makeFile('app.py'), makeFile('predict.py')]);
    mockChunks([makeChunk('app.py', 'from predict import run\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].source).toBe('app.py');
    expect(edges[0].target).toBe('predict.py');
  });

  test('resolves "import styles" to styles.py', async () => {
    mockFiles([makeFile('app.py'), makeFile('styles.py')]);
    mockChunks([makeChunk('app.py', 'import styles\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('styles.py');
  });

  test('resolves relative import "from .utils import helper"', async () => {
    mockFiles([makeFile('pkg/app.py'), makeFile('pkg/utils.py')]);
    mockChunks([makeChunk('pkg/app.py', 'from .utils import helper\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('pkg/utils.py');
  });

  test('resolves package import to __init__.py', async () => {
    mockFiles([makeFile('app.py'), makeFile('models/__init__.py')]);
    mockChunks([makeChunk('app.py', 'import models\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('models/__init__.py');
  });

  test('resolves "from models.classifier import Model" to models/classifier.py', async () => {
    mockFiles([makeFile('app.py'), makeFile('models/classifier.py')]);
    mockChunks([makeChunk('app.py', 'from models.classifier import Model\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('models/classifier.py');
  });

  test('does not create edge for unresolvable import', async () => {
    mockFiles([makeFile('app.py')]);
    mockChunks([makeChunk('app.py', 'from predict import run\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(0);
  });
});

// ── Python external package filtering ────────────────────────────────────────

describe('Python – external packages ignored', () => {
  const EXTERNALS = [
    'import numpy',
    'import pandas',
    'import flask',
    'import torch',
    'from sklearn.linear_model import LinearRegression',
    'from tensorflow import keras',
    'import os',
    'import sys',
    'from pathlib import Path',
    'from collections import defaultdict',
    'import gradio',
    'import streamlit',
  ];

  test.each(EXTERNALS)('ignores external: %s', async (importLine) => {
    mockFiles([makeFile('app.py')]);
    mockChunks([makeChunk('app.py', importLine + '\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(0);
  });
});

// ── JavaScript import resolution ──────────────────────────────────────────────

describe('JavaScript – local import resolution', () => {
  test('resolves ES import with relative path', async () => {
    mockFiles([makeFile('src/app.js', 'javascript'), makeFile('src/utils.js', 'javascript')]);
    mockChunks([makeChunk('src/app.js', "import { helper } from './utils'\n", 'import-block', 'javascript')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('src/utils.js');
  });

  test('resolves require() call', async () => {
    mockFiles([makeFile('index.js', 'javascript'), makeFile('lib/db.js', 'javascript')]);
    mockChunks([makeChunk('index.js', "const db = require('./lib/db')\n", 'import-block', 'javascript')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('lib/db.js');
  });

  test('ignores npm packages (no leading dot)', async () => {
    mockFiles([makeFile('index.js', 'javascript')]);
    mockChunks([makeChunk('index.js', "import express from 'express'\nimport axios from 'axios'\n", 'import-block', 'javascript')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(0);
  });

  test('resolves import without extension to .js file', async () => {
    mockFiles([makeFile('app.js', 'javascript'), makeFile('helpers.js', 'javascript')]);
    mockChunks([makeChunk('app.js', "import { x } from './helpers'\n", 'import-block', 'javascript')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('helpers.js');
  });
});

// ── Deduplication ─────────────────────────────────────────────────────────────

describe('deduplication', () => {
  test('duplicate imports produce only one edge', async () => {
    mockFiles([makeFile('app.py'), makeFile('predict.py')]);
    mockChunks([
      makeChunk('app.py', 'from predict import run\nfrom predict import score\n'),
    ]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
  });

  test('each edge id is unique', async () => {
    mockFiles([makeFile('a.py'), makeFile('b.py'), makeFile('c.py')]);
    mockChunks([
      makeChunk('a.py', 'import b\nimport c\n'),
      makeChunk('b.py', 'import c\n'),
    ]);
    const { edges } = await buildDependencyGraph('repo1');
    const ids = edges.map((e) => e.id);
    expect(ids.length).toBe(new Set(ids).size);
  });
});

// ── Fallback: scan all chunks when no import-block exists ─────────────────────

describe('fallback chunk scanning', () => {
  test('finds imports in sliding-window chunks when no import-block exists', async () => {
    mockFiles([makeFile('app.py'), makeFile('predict.py')]);
    mockChunks([
      makeChunk('app.py', 'from predict import run\ndef main():\n    run()\n', 'sliding-window'),
    ]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges.length).toBe(1);
    expect(edges[0].target).toBe('predict.py');
  });
});

// ── Statistics ────────────────────────────────────────────────────────────────

describe('statistics', () => {
  test('statistics reflect correct counts', async () => {
    mockFiles([
      makeFile('app.py'),
      makeFile('predict.py'),
      makeFile('styles.py'),   // isolated
    ]);
    mockChunks([
      makeChunk('app.py', 'from predict import run\n'),
    ]);
    const { statistics } = await buildDependencyGraph('repo1');
    expect(statistics.totalFiles).toBe(3);
    expect(statistics.totalDependencies).toBe(1);
    expect(statistics.connectedFiles).toBe(2);
    expect(statistics.isolatedFiles).toBe(1);
  });

  test('all isolated: connectedFiles=0, isolatedFiles=totalFiles', async () => {
    mockFiles([makeFile('a.py'), makeFile('b.py')]);
    mockChunks([]);
    const { statistics } = await buildDependencyGraph('repo1');
    expect(statistics.connectedFiles).toBe(0);
    expect(statistics.isolatedFiles).toBe(2);
  });
});

// ── Node shape ────────────────────────────────────────────────────────────────

describe('node shape', () => {
  test('nodes have required fields', async () => {
    mockFiles([makeFile('app.py'), makeFile('predict.py')]);
    mockChunks([makeChunk('app.py', 'from predict import run\n')]);
    const { nodes } = await buildDependencyGraph('repo1');
    for (const n of nodes) {
      expect(n).toHaveProperty('id');
      expect(n).toHaveProperty('filePath');
      expect(n).toHaveProperty('label');
      expect(n).toHaveProperty('language');
      expect(n).toHaveProperty('type', 'file');
      expect(n).toHaveProperty('importCount');
      expect(n).toHaveProperty('importedByCount');
      expect(n).toHaveProperty('isolated');
    }
  });

  test('label is the filename without directory', async () => {
    mockFiles([makeFile('models/classifier.py')]);
    mockChunks([]);
    const { nodes } = await buildDependencyGraph('repo1');
    expect(nodes[0].label).toBe('classifier.py');
  });

  test('connected nodes have isolated=false', async () => {
    mockFiles([makeFile('app.py'), makeFile('predict.py')]);
    mockChunks([makeChunk('app.py', 'from predict import run\n')]);
    const { nodes } = await buildDependencyGraph('repo1');
    const app     = nodes.find((n) => n.filePath === 'app.py');
    const predict = nodes.find((n) => n.filePath === 'predict.py');
    expect(app.isolated).toBe(false);
    expect(predict.isolated).toBe(false);
  });
});

// ── Edge shape ────────────────────────────────────────────────────────────────

describe('edge shape', () => {
  test('edges have id, source, target, type', async () => {
    mockFiles([makeFile('app.py'), makeFile('predict.py')]);
    mockChunks([makeChunk('app.py', 'from predict import run\n')]);
    const { edges } = await buildDependencyGraph('repo1');
    expect(edges[0]).toHaveProperty('id');
    expect(edges[0]).toHaveProperty('source', 'app.py');
    expect(edges[0]).toHaveProperty('target', 'predict.py');
    expect(edges[0]).toHaveProperty('type', 'imports');
  });
});
