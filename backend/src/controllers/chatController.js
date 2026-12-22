const mongoose   = require('mongoose');
const Repository = require('../models/Repository');
const ChatSession = require('../models/ChatSession');
const ChatMessage = require('../models/ChatMessage');
const { askQuestion } = require('../services/chat/chatService');

// ── Helpers ───────────────────────────────────────────────────────────────────

function validOid(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

async function assertRepoOwnership(repositoryId, userId) {
  if (!validOid(repositoryId)) {
    const e = new Error('Invalid repository ID'); e.status = 400; throw e;
  }
  const repo = await Repository.findById(repositoryId).select('owner indexStatus');
  if (!repo) {
    const e = new Error('Repository not found'); e.status = 404; throw e;
  }
  if (repo.owner.toString() !== userId.toString()) {
    const e = new Error('Not authorised'); e.status = 403; throw e;
  }
  if (repo.indexStatus !== 'completed') {
    const e = new Error(`Repository is not fully indexed (status: ${repo.indexStatus})`);
    e.status = 409; throw e;
  }
  return repo;
}

async function assertSessionOwnership(sessionId, userId) {
  if (!validOid(sessionId)) {
    const e = new Error('Invalid session ID'); e.status = 400; throw e;
  }
  const session = await ChatSession.findById(sessionId);
  if (!session) {
    const e = new Error('Chat session not found'); e.status = 404; throw e;
  }
  if (session.userId.toString() !== userId.toString()) {
    const e = new Error('Not authorised'); e.status = 403; throw e;
  }
  return session;
}

// ── POST /api/chat/sessions ───────────────────────────────────────────────────

const createSession = async (req, res, next) => {
  try {
    const { repositoryId, title } = req.body;
    await assertRepoOwnership(repositoryId, req.user._id);

    const session = await ChatSession.create({
      userId:       req.user._id,
      repositoryId,
      title:        title?.trim().slice(0, 120) || 'New chat',
    });

    res.status(201).json(session);
  } catch (err) {
    if (!err.isAxiosError && err.status) res.status(err.status);
    next(err);
  }
};

// ── GET /api/chat/sessions?repositoryId= ─────────────────────────────────────

const listSessions = async (req, res, next) => {
  try {
    const { repositoryId } = req.query;
    const filter = { userId: req.user._id };
    if (repositoryId) {
      if (!validOid(repositoryId)) { res.status(400); throw new Error('Invalid repositoryId'); }
      filter.repositoryId = repositoryId;
    }
    const sessions = await ChatSession.find(filter).sort({ updatedAt: -1 }).select('-__v');
    res.json(sessions);
  } catch (err) {
    if (!err.isAxiosError && err.status) res.status(err.status);
    next(err);
  }
};

// ── GET /api/chat/sessions/:sessionId ────────────────────────────────────────

const getSession = async (req, res, next) => {
  try {
    const session = await assertSessionOwnership(req.params.sessionId, req.user._id);
    res.json(session);
  } catch (err) {
    if (!err.isAxiosError && err.status) res.status(err.status);
    next(err);
  }
};

// ── DELETE /api/chat/sessions/:sessionId ─────────────────────────────────────

const deleteSession = async (req, res, next) => {
  try {
    const session = await assertSessionOwnership(req.params.sessionId, req.user._id);
    await ChatMessage.deleteMany({ sessionId: session._id });
    await ChatSession.findByIdAndDelete(session._id);
    res.json({ message: 'Session deleted' });
  } catch (err) {
    if (!err.isAxiosError && err.status) res.status(err.status);
    next(err);
  }
};

// ── GET /api/chat/sessions/:sessionId/messages ───────────────────────────────

const getMessages = async (req, res, next) => {
  try {
    await assertSessionOwnership(req.params.sessionId, req.user._id);
    const messages = await ChatMessage.find({ sessionId: req.params.sessionId })
      .sort({ createdAt: 1 })
      .select('-__v');
    res.json(messages);
  } catch (err) {
    if (!err.isAxiosError && err.status) res.status(err.status);
    next(err);
  }
};

// ── POST /api/chat/sessions/:sessionId/messages ───────────────────────────────

const askHandler = async (req, res, next) => {
  try {
    const session = await assertSessionOwnership(req.params.sessionId, req.user._id);
    await assertRepoOwnership(session.repositoryId.toString(), req.user._id);

    const { question } = req.body;
    if (!question || typeof question !== 'string' || !question.trim()) {
      res.status(400); throw new Error('question is required');
    }
    const trimmedQuestion = question.trim().slice(0, 2000);

    // Persist user message
    const userMessage = await ChatMessage.create({
      sessionId: session._id,
      role:      'user',
      content:   trimmedQuestion,
    });

    // Build history for context (last MAX_HISTORY_TURNS * 2 messages)
    const recentMessages = await ChatMessage.find({ sessionId: session._id, _id: {$lt:userMessage._id} })
      .sort({ createdAt: -1 })
      .limit(14)
      .select('role content');
    const history = recentMessages.reverse().map((m) => ({
      role:    m.role,
      content: m.content,
    }));

    // Run RAG pipeline
    const { answer, citations, degraded, retrieval } = await askQuestion(
      trimmedQuestion,
      session.repositoryId.toString(),
      history
    );

    // Persist assistant message
    const assistantMsg = await ChatMessage.create({
      sessionId: session._id,
      role:      'assistant',
      content:   answer,
      citations, retrieval, degraded,
    });

    // Update session title from first question if still default
    if (session.title === 'New chat') {
      await ChatSession.findByIdAndUpdate(session._id, {
        title: trimmedQuestion.slice(0, 80),
      });
    }

    res.json({
      message: assistantMsg, mode: retrieval.mode, retrieval,
      degraded,
    });
  } catch (err) {
    if (!err.isAxiosError && err.status) res.status(err.status);
    next(err);
  }
};

module.exports = { createSession, listSessions, getSession, deleteSession, getMessages, askHandler };
