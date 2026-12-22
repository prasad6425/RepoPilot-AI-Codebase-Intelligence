const express = require('express');
const {
  importGithubRepo, uploadZipRepo,
  listRepos, getRepo, deleteRepo,
  getTree, searchFiles, getFileContent,
  getDependencies,
} = require('../controllers/repositoryController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// All routes require authentication
router.use(protect);
router.use('/:id/intelligence',require('./intelligenceRoutes').router);

router.get('/',                       listRepos);
router.post('/github',                importGithubRepo);
router.post('/upload',                uploadZipRepo);
router.get('/:id',                    getRepo);
router.delete('/:id',                 deleteRepo);
router.get('/:id/tree',               getTree);
router.get('/:id/dependencies',       getDependencies);
router.get('/:id/files/content',      getFileContent);
router.get('/:id/files',              searchFiles);

module.exports = router;
