const mongoose = require('mongoose');
const Repository = require('../models/Repository');
const { keywordSearch } = require('../services/retrieval/bm25Service');
const { vectorSearch }  = require('../services/retrieval/vectorService');
const { retrieveChunks } = require('../services/chat/chatService');
const { DEFAULT_TOP_K, RRF_K } = require('../services/retrieval/retrievalConfig');

// ── Shared validation ─────────────────────────────────────────────────────────

function parseSearchBody(body) {
  const { query, repositoryId, topK, k } = body;

  if (!query || typeof query !== 'string' || !query.trim()) {
    const err = new Error('query is required and must be a non-empty string');
    err.status = 400;
    throw err;
  }
  if (typeof repositoryId !== "string" || !mongoose.Types.ObjectId.isValid(repositoryId)) {
    const err = new Error('repositoryId must be a valid MongoDB ObjectId');
    err.status = 400;
    throw err;
  }

  return {
    query:        query.trim().slice(0,2000),
    repositoryId: repositoryId.trim(),
    topK:         Number.isInteger(topK) && topK > 0 ? Math.min(topK,50) : DEFAULT_TOP_K,
    k:            Number.isFinite(k)     && k > 0    ? k    : RRF_K,
  };
}

/** Assert the repository exists and belongs to the requesting user. */
async function assertRepoOwnership(repositoryId, userId) {
  const repo = await Repository.findById(repositoryId).select('owner indexStatus');
  if (!repo) {
    const err = new Error('Repository not found');
    err.status = 404;
    throw err;
  }
  if (repo.owner.toString() !== userId.toString()) {
    const err = new Error('Not authorised to search this repository');
    err.status = 403;
    throw err;
  }
  if (repo.indexStatus !== 'completed') {
    const err = new Error(`Repository is not fully indexed (status: ${repo.indexStatus})`);
    err.status = 409;
    throw err;
  }
}

// ── POST /api/search/keyword ──────────────────────────────────────────────────

const keywordSearchHandler = async (req, res, next) => {
  try {
    const { query, repositoryId, topK } = parseSearchBody(req.body);
    await assertRepoOwnership(repositoryId, req.user._id);

    const results = await keywordSearch(query, repositoryId, { topK });

    res.json({
      query,
      mode:    'keyword',
      topK,
      count:   results.length,
      results: results.slice(0, topK),
    });
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ── POST /api/search/semantic ─────────────────────────────────────────────────

const semanticSearchHandler = async (req, res, next) => {
  try {
    const { query, repositoryId, topK } = parseSearchBody(req.body);
    await assertRepoOwnership(repositoryId, req.user._id);

    let results
    try {results=await vectorSearch(query, repositoryId, { topK })}
    catch(err){
      return res.status(503).json({mode:'unavailable',message:err.safe?err.message:'Semantic retrieval failed.',results:[]})
    }

    res.json({
      query,
      mode:    'semantic',
      topK,
      count:   results.length,
      results: results.slice(0, topK),
    });
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

// ── POST /api/search/hybrid ───────────────────────────────────────────────────

const hybridSearchHandler = async (req, res, next) => {
  try {
    const { query, repositoryId, topK, k } = parseSearchBody(req.body);
    await assertRepoOwnership(repositoryId, req.user._id);

    // Run both retrievers concurrently; capture vector failure explicitly
    const {chunks, degraded, retrieval} = await retrieveChunks(query,repositoryId,topK,k)
    res.json({query,mode:retrieval.mode,degraded,reason:retrieval.reason,retrieval,topK,rrfK:k,count:chunks.length,results:chunks})
  } catch (err) {
    if (err.status) res.status(err.status);
    next(err);
  }
};

module.exports = { keywordSearchHandler, semanticSearchHandler, hybridSearchHandler };
