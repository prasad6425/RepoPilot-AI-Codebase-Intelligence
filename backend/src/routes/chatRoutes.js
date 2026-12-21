const express = require('express');
const {
  createSession, listSessions, getSession, deleteSession,
  getMessages, askHandler,
} = require('../controllers/chatController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.post('/sessions',                              createSession);
router.get('/sessions',                               listSessions);
router.get('/sessions/:sessionId',                    getSession);
router.delete('/sessions/:sessionId',                 deleteSession);
router.get('/sessions/:sessionId/messages',           getMessages);
router.post('/sessions/:sessionId/messages',          askHandler);

module.exports = router;
