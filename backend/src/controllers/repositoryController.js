const mongoose = require('mongoose');
const Repository = require('../models/Repository');
const RepoFile   = require('../models/RepoFile');
const IndexJob   = require('../models/IndexJob');
const { importFromGithub }    = require('../utils/githubImport');
const { extractFiles }        = require('../utils/archiveExtractor');
const { handleUpload }        = require('../middleware/uploadMiddleware');
const { runIndexingJob }      = require('../jobs/indexingJob');
const { buildDependencyGraph } = require('../services/dependency/dependencyService');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

/** Fetch a repo and assert it belongs to the requesting user. */
async function findOwnedRepo(repoId, userId) {
  if (!isValidObjectId(repoId)) {
    const err = new Error('Invalid repository ID');
    err.status = 400;
    throw err;
  }
  const repo = await Repository.findById(repoId).select('+workerPid');
  if (!repo) {
    const err = new Error('Repository not found');
    err.status = 404;
    throw err;
  }
  if (repo.owner.toString() !== userId.toString()) {
    const err = new Error('Not authorised to access this repository');
    err.status = 403;
    throw err;
  }
  return repo;
}

// ─── Shared DB persistence ────────────────────────────────────────────────────

async function persistImport({ userId, name, description, source, githubUrl, defaultBranch, files }) {
  const languageSet = new Set(files.map((f) => f.language).filter((l) => l !== 'unknown'));

  const repository = await Repository.create({
    owner:         userId,
    name,
    description,
    source,
    githubUrl:     githubUrl     || undefined,
    defaultBranch: defaultBranch || 'main',
    languages:     [...languageSet],
    indexStatus:   'queued', workerPid: process.pid,
    fileCount:     files.length,
  });

  try {
    await RepoFile.insertMany(
      files.map((f) => ({
        repositoryId: repository._id,
        filePath:     f.filePath,
        language:     f.language,
        content:      f.content,
        size:         f.size,
      })),
      { ordered: false }
    );
  } catch (insertErr) {
    await Repository.findByIdAndDelete(repository._id);
    throw new Error(`Failed to store repository files: ${insertErr.message}`);
  }

  const job = await IndexJob.create({
    repositoryId: repository._id,
    status:       'queued',
    filesTotal:   files.length,
  });

  return { repository, job };
}

// ─── POST /api/repositories/github ───────────────────────────────────────────

const importGithubRepo = async (req, res, next) => {
  try {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
      res.status(400); throw new Error('A GitHub repository URL is required');
    }
    const existing = await Repository.findOne({ owner: req.user._id, githubUrl: url.trim() });
    if (existing) {
      res.status(409); throw new Error('You have already imported this repository');
    }
    const { metadata, files } = await importFromGithub(url.trim());
    const { repository, job } = await persistImport({
      userId: req.user._id, name: metadata.name, description: metadata.description,
      source: 'github', githubUrl: url.trim(), defaultBranch: metadata.defaultBranch, files,
    });
    // Fire-and-forget: respond immediately, index in the background
    runIndexingJob(repository._id, job._id).catch((err) =>
      console.error(`[importGithubRepo] background job error: ${err.message}`)
    );
    res.status(201).json({
      repository: {
        _id: repository._id, name: repository.name, description: repository.description,
        githubUrl: repository.githubUrl, defaultBranch: repository.defaultBranch,
        languages: repository.languages, fileCount: repository.fileCount,
        indexStatus: repository.indexStatus, source: repository.source,
        createdAt: repository.createdAt,
      },
      job: { _id: job._id, status: job.status, filesTotal: job.filesTotal },
    });
  } catch (err) { next(err); }
};

// ─── POST /api/repositories/upload ───────────────────────────────────────────

const uploadZipRepo = async (req, res, next) => {
  try {
    await handleUpload(req, res);
    if (!req.file) {
      res.status(400); throw new Error('No file received. Send a ZIP archive in the "archive" field');
    }
    const rawName = req.file.originalname.replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9_.-]/g, '-').slice(0, 100) || 'uploaded-repo';
    let files;
    try {
      files = extractFiles(req.file.buffer, { stripTopLevel: true });
    } catch (extractErr) {
      res.status(422); throw extractErr;
    }
    if (files.length === 0) {
      res.status(422); throw new Error('No supported source files found in the uploaded archive');
    }
    const { repository, job } = await persistImport({
      userId: req.user._id, name: rawName, description: '', source: 'zip', files,
    });
    // Fire-and-forget: respond immediately, index in the background
    runIndexingJob(repository._id, job._id).catch((err) =>
      console.error(`[uploadZipRepo] background job error: ${err.message}`)
    );
    res.status(201).json({
      repository: {
        _id: repository._id, name: repository.name, description: repository.description,
        source: repository.source, languages: repository.languages,
        fileCount: repository.fileCount, indexStatus: repository.indexStatus,
        createdAt: repository.createdAt,
      },
      job: { _id: job._id, status: job.status, filesTotal: job.filesTotal },
    });
  } catch (err) { next(err); }
};

// ─── GET /api/repositories ───────────────────────────────────────────────────

const listRepos = async (req, res, next) => {
  try {
    const repos = await Repository.find({ owner: req.user._id })
      .select('-__v')
      .sort({ createdAt: -1 });
    res.json(repos);
  } catch (err) { next(err); }
};

// ─── GET /api/repositories/:id ───────────────────────────────────────────────

const getRepo = async (req, res, next) => {
  try {
    const repo = await findOwnedRepo(req.params.id, req.user._id);
    const latestJob = await IndexJob.findOne({ repositoryId: repo._id }).sort({ createdAt: -1 }).select('status filesTotal filesProcessed issue');
    const {workerPid,...metadata}=repo.toObject()
    res.json({ ...metadata, latestJob: latestJob || null });
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ─── DELETE /api/repositories/:id ────────────────────────────────────────────

const deleteRepo = async (req, res, next) => {
  try {
    const repo = await findOwnedRepo(req.params.id, req.user._id);
    if (['processing','queued'].includes(repo.indexStatus)) return res.status(409).json({message:'Wait for indexing to finish.'})
    await RepoFile.deleteMany({ repositoryId: repo._id });
    await IndexJob.deleteMany({ repositoryId: repo._id });
    await require('../models/CodeChunk').deleteMany({repositoryId:repo._id})
    await require('../services/dependency/snapshot').Snapshot.deleteMany({repositoryId:repo._id})
    await mongoose.connection.collection('syncbackups').deleteMany({'file.repositoryId':repo._id})
    await Repository.findByIdAndDelete(repo._id);
    res.json({ message: 'Repository deleted successfully' });
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ─── GET /api/repositories/:id/tree ──────────────────────────────────────────

const getTree = async (req, res, next) => {
  try {
    await findOwnedRepo(req.params.id, req.user._id);
    const files = await RepoFile.find({ repositoryId: req.params.id })
      .select('filePath language size')
      .sort({ filePath: 1 });

    // Build a nested tree structure from flat file paths
    const root = Object.create(null);
    for (const file of files) {
      const parts = file.filePath.split('/');
      let node = root;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!node[parts[i]]) node[parts[i]] = { __type: 'dir', __children: Object.create(null) };
        node = node[parts[i]].__children;
      }
      const filename = parts[parts.length - 1];
      node[filename] = {
        __type:    'file',
        filePath:  file.filePath,
        language:  file.language,
        size:      file.size,
      };
    }

    res.json(root);
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ─── GET /api/repositories/:id/files?q=&language= ────────────────────────────

const searchFiles = async (req, res, next) => {
  try {
    await findOwnedRepo(req.params.id, req.user._id);

    const { q = '', language } = req.query;
    const filter = { repositoryId: req.params.id };
    if (typeof q !== 'string' || (language && typeof language !== 'string')) return res.status(400).json({message:'Invalid filter'})
    if (q) filter.filePath = { $regex: q.slice(0,200).replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), $options: 'i' };
    if (language) filter.language = language;

    const files = await RepoFile.find(filter)
      .select('filePath language size')
      .sort({ filePath: 1 })
      .limit(200);

    res.json(files);
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ─── GET /api/repositories/:id/files/content?path= ───────────────────────────

const getFileContent = async (req, res, next) => {
  try {
    await findOwnedRepo(req.params.id, req.user._id);

    const { path: filePath } = req.query;
    if (!filePath || typeof filePath !== 'string') {
      res.status(400); throw new Error('A file path query parameter is required');
    }

    // Validate the path belongs to this repository — prevents cross-repo access
    const file = await RepoFile.findOne({
      repositoryId: req.params.id,
      filePath:     filePath.trim(),
    }).select('filePath language size content');

    if (!file) {
      res.status(404); throw new Error('File not found in this repository');
    }

    res.json({
      filePath: file.filePath,
      language: file.language,
      size:     file.size,
      content:  file.content,
    });
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ─── GET /api/repositories/:id/dependencies ─────────────────────────────────

const getDependencies = async (req, res, next) => {
  try {
    const repo = await findOwnedRepo(req.params.id, req.user._id);
    if (repo.indexStatus !== 'completed') {
      res.status(409);
      throw new Error(`Repository is not fully indexed (status: ${repo.indexStatus})`);
    }
    const graph = await buildDependencyGraph(repo._id.toString());
    res.json(graph);
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

module.exports = {
  importGithubRepo, uploadZipRepo,
  listRepos, getRepo, deleteRepo,
  getTree, searchFiles, getFileContent,
  getDependencies, findOwnedRepo,
};
