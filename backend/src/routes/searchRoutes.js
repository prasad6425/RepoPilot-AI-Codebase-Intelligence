const express = require('express');
const { keywordSearchHandler, semanticSearchHandler, hybridSearchHandler } = require('../controllers/searchController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.post('/keyword',  keywordSearchHandler);
router.post('/semantic', semanticSearchHandler);
router.post('/hybrid',   hybridSearchHandler);

module.exports = router;
