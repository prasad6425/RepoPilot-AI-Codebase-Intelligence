const path = require('path');
const CodeChunk = require('../../models/CodeChunk');
const RepoFile  = require('../../models/RepoFile');

// ── External package lists (never resolve these as local files) ───────────────

const PY_STDLIB = new Set([
  'abc','ast','asyncio','base64','builtins','collections','concurrent','contextlib',
  'copy','csv','dataclasses','datetime','decimal','difflib','email','enum','errno',
  'functools','gc','glob','gzip','hashlib','heapq','hmac','html','http','importlib',
  'inspect','io','itertools','json','keyword','linecache','locale','logging','math',
  'mimetypes','multiprocessing','operator','os','pathlib','pickle','platform','pprint',
  'queue','random','re','shutil','signal','socket','sqlite3','ssl','stat','string',
  'struct','subprocess','sys','tarfile','tempfile','textwrap','threading','time',
  'timeit','traceback','types','typing','unicodedata','unittest','urllib','uuid',
  'warnings','weakref','xml','xmlrpc','zipfile','zlib',
]);

const PY_THIRD_PARTY_PREFIXES = [
  'flask','django','fastapi','starlette','uvicorn','gunicorn',
  'numpy','pandas','scipy','matplotlib','seaborn','sklearn','tensorflow','torch',
  'keras','cv2','PIL','requests','httpx','aiohttp','sqlalchemy','alembic',
  'pydantic','celery','redis','pymongo','motor','boto3','botocore','aws',
  'google','azure','stripe','twilio','sendgrid','jwt','bcrypt','cryptography',
  'yaml','toml','dotenv','click','typer','rich','tqdm','loguru','pytest',
  'setuptools','pkg_resources','six','attrs','cattrs','marshmallow','cerberus',
  'gradio','streamlit','dash','plotly','bokeh','altair','transformers','diffusers',
  'huggingface_hub','openai','anthropic','langchain','llama_index','chromadb',
  'pinecone','weaviate','qdrant','faiss','sentence_transformers',
];

function isPyExternal(moduleName) {
  const root = moduleName.split('.')[0];
  if (PY_STDLIB.has(root)) return true;
  return PY_THIRD_PARTY_PREFIXES.some((p) => root === p || root.startsWith(p));
}

// ── Import extraction from raw source text ────────────────────────────────────

function extractJsImports(content) {
  const imports = [];
  // ES import: import ... from '...' and import('...')
  const esRe = /(?:^|\s)import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
  let m;
  while ((m = esRe.exec(content)) !== null) imports.push(m[1]);
  // require('...')
  const reqRe = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((m = reqRe.exec(content)) !== null) imports.push(m[1]);
  return [...new Set(imports)];
}

function extractPyImports(content) {
  const imports = [];
  let m;
  // from .module import ... / from module import ...
  const fromRe = /^from\s+(\.+[\w.]*|[\w.]+)\s+import/gm;
  while ((m = fromRe.exec(content)) !== null) imports.push(m[1]);
  // import module, module2
  const impRe = /^import\s+([\w.,\s]+)/gm;
  while ((m = impRe.exec(content)) !== null)
    m[1].split(',').forEach((s) => imports.push(s.trim().split(/\s+/)[0]));
  return [...new Set(imports)];
}

// ── Path resolution ───────────────────────────────────────────────────────────

const JS_EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'];

function resolveJsImport(importStr, sourceFilePath, filePathSet) {
  if (!importStr.startsWith('.')) return null;
  const sourceDir = path.posix.dirname(sourceFilePath);
  const resolved  = path.posix.normalize(path.posix.join(sourceDir, importStr));
  if (filePathSet.has(resolved)) return resolved;
  for (const ext of JS_EXTENSIONS) {
    if (filePathSet.has(resolved + ext)) return resolved + ext;
  }
  for (const ext of JS_EXTENSIONS) {
    const idx = path.posix.join(resolved, `index${ext}`);
    if (filePathSet.has(idx)) return idx;
  }
  return null;
}

function resolvePyImport(importStr, sourceFilePath, filePathSet) {
  // Relative import: .module or ..module
  const relMatch = importStr.match(/^(\.+)(.*)/);
  if (relMatch) {
    const dots = relMatch[1].length;
    const rest = relMatch[2].replace(/\./g, '/');
    let base = path.posix.dirname(sourceFilePath);
    for (let i = 1; i < dots; i++) base = path.posix.dirname(base);
    if (rest) {
      const direct = path.posix.join(base, rest) + '.py';
      if (filePathSet.has(direct)) return direct;
      const pkg = path.posix.join(base, rest, '__init__.py');
      if (filePathSet.has(pkg)) return pkg;
    } else {
      const init = path.posix.join(base, '__init__.py');
      if (filePathSet.has(init)) return init;
    }
    return null;
  }

  // Skip known external packages
  if (isPyExternal(importStr)) return null;

  // Absolute import: try as path relative to repo root
  const asPath = importStr.replace(/\./g, '/');
  if (filePathSet.has(asPath + '.py')) return asPath + '.py';
  if (filePathSet.has(asPath + '/__init__.py')) return asPath + '/__init__.py';

  // Try relative to the source file's directory
  const sourceDir = path.posix.dirname(sourceFilePath);
  if (sourceDir && sourceDir !== '.') {
    const rel = path.posix.join(sourceDir, asPath) + '.py';
    if (filePathSet.has(rel)) return rel;
    const relPkg = path.posix.join(sourceDir, asPath, '__init__.py');
    if (filePathSet.has(relPkg)) return relPkg;
  }

  return null;
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Build a dependency graph for a repository.
 * ALL indexed files appear as nodes; edges are only created when an import
 * resolves to another file in the same repository.
 *
 * @param {string} repositoryId
 * @returns {Promise<{ nodes, edges, statistics }>}
 */
async function buildDependencyGraph(repositoryId) {
  const repoFiles = await RepoFile.find({ repositoryId })
    .select('filePath language')
    .lean();

  if (repoFiles.length === 0) return { nodes: [], edges: [], statistics: { totalFiles: 0, totalDependencies: 0, connectedFiles: 0, isolatedFiles: 0 } };

  const filePathSet = new Set(repoFiles.map((f) => f.filePath));
  const langByPath  = new Map(repoFiles.map((f) => [f.filePath, f.language]));

  // Fetch ALL chunks for this repo — we scan every chunk type so we never
  // miss imports that ended up in file-header or sliding-window chunks
  // (e.g. when the Python worker times out and falls back to sliding-window).
  const allChunks = await CodeChunk.find({ repositoryId })
    .select('filePath chunkType content language')
    .lean();

  // Group chunks by file; prefer import-block, fall back to all chunks
  const chunksByFile = new Map();
  for (const chunk of allChunks) {
    if (!chunksByFile.has(chunk.filePath)) chunksByFile.set(chunk.filePath, []);
    chunksByFile.get(chunk.filePath).push(chunk);
  }

  const edgeSet = new Set();
  const edges   = [];

  for (const [filePath, chunks] of chunksByFile) {
    const lang = langByPath.get(filePath) || 'unknown';

    // Prefer import-block chunks; if none exist, scan all chunks for the file
    const importChunks = chunks.filter((c) => c.chunkType === 'import-block');
    const scanChunks   = importChunks.length > 0 ? importChunks : chunks;

    const rawImports = new Set();
    for (const chunk of scanChunks) {
      const extracted = lang === 'python'
        ? extractPyImports(chunk.content)
        : extractJsImports(chunk.content);
      for (const imp of extracted) rawImports.add(imp);
    }

    for (const raw of rawImports) {
      const target = lang === 'python'
        ? resolvePyImport(raw, filePath, filePathSet)
        : resolveJsImport(raw, filePath, filePathSet);

      if (!target || target === filePath) continue;
      const key = `${filePath}||${target}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push({ id: key, source: filePath, target, type: 'imports' });
    }
  }

  // Compute per-node degree
  const outDegree = new Map();
  const inDegree  = new Map();
  for (const e of edges) {
    outDegree.set(e.source, (outDegree.get(e.source) || 0) + 1);
    inDegree.set(e.target,  (inDegree.get(e.target)  || 0) + 1);
  }

  const connectedSet = new Set();
  for (const e of edges) { connectedSet.add(e.source); connectedSet.add(e.target); }

  // ALL files become nodes (not just those with edges)
  const nodes = repoFiles.map((f) => ({
    id:              f.filePath,
    filePath:        f.filePath,
    label:           f.filePath.split('/').pop(),
    language:        f.language || 'unknown',
    type:            'file',
    importCount:     outDegree.get(f.filePath) || 0,
    importedByCount: inDegree.get(f.filePath)  || 0,
    isolated:        !connectedSet.has(f.filePath),
  }));

  const statistics = {
    totalFiles:       repoFiles.length,
    totalDependencies: edges.length,
    connectedFiles:   connectedSet.size,
    isolatedFiles:    repoFiles.length - connectedSet.size,
  };

  return { nodes, edges, statistics };
}

module.exports = { buildDependencyGraph, resolveJsImport, resolvePyImport };
