const fs = require('fs');
const { slugify } = require('./slugify');
const { dataPath } = require('../../utils/dataDir');

const backupDB = () => {
  const backupsDir = dataPath('db_backups');
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const slug = slugify();

  const srcPath = dataPath('db.sqlite');
  const destPath = dataPath('db_backups', slug);

  if (fs.existsSync(srcPath)) {
    if (!fs.existsSync(destPath)) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
};

module.exports = backupDB;
