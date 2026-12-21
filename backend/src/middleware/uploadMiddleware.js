const multer = require('multer');
const { MAX_ARCHIVE_BYTES } = require('../utils/archiveExtractor');

const ALLOWED_MIME_TYPES = new Set([
  'application/zip',
  'application/x-zip',
  'application/x-zip-compressed',
  'application/octet-stream', // some browsers send this for .zip
]);

// Multer fileFilter runs before the buffer is written anywhere.
// Rejecting here means no bytes are buffered for invalid uploads.
function fileFilter(_req, file, cb) {
  const mimeOk = ALLOWED_MIME_TYPES.has(file.mimetype);
  const extOk  = file.originalname.toLowerCase().endsWith('.zip');

  if (mimeOk && extOk) {
    cb(null, true);
  } else {
    cb(new Error('Only ZIP archives are accepted'), false);
  }
}

const upload = multer({
  storage: multer.memoryStorage(), // buffer lives in req.file.buffer — no temp files created by Multer
  limits: {
    fileSize: MAX_ARCHIVE_BYTES,   // 100 MB — Multer enforces this before fileFilter
    files: 1,                      // reject multi-file uploads
  },
  fileFilter,
});

// Single-file upload field named "archive"
const uploadZip = upload.single('archive');

// Wrap Multer in a promise so the controller can await it and catch errors
// through the standard Express error handler rather than Multer's callback style.
function handleUpload(req, res) {
  return new Promise((resolve, reject) => {
    uploadZip(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          const mb = MAX_ARCHIVE_BYTES / 1024 / 1024;
          reject(new Error(`Archive exceeds the ${mb} MB upload limit`));
        } else {
          reject(new Error(`Upload error: ${err.message}`));
        }
      } else if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

module.exports = { handleUpload };
