const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { dataPath } = require('../utils/dataDir');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadsDir = dataPath('uploads');
    fs.mkdirSync(uploadsDir, { recursive: true });
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const safeName = path
      .basename(file.originalname)
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}--${safeName}`);
  },
});

const supportedTypes = ['jpg', 'jpeg', 'png', 'svg', 'svg+xml', 'x-icon'];

const fileFilter = (req, file, cb) => {
  const subtype = (file.mimetype || '').split('/')[1];
  if (supportedTypes.includes(subtype)) {
    cb(null, true);
  } else {
    cb(null, false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

module.exports = upload.single('icon');
