const fs = require('fs');
const { getDataDir, dataPath } = require('../dataDir');

const Logger = require('../Logger');
const logger = new Logger();

const createFile = async (file) => {
  const { name, msg, template, isJSON } = file;

  const dataDir = getDataDir();
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const destPath = dataPath(name);

  if (fs.existsSync(destPath)) {
    if (process.env.NODE_ENV == 'development') {
      logger.log(msg.found);
    }

    return;
  }

  fs.writeFileSync(destPath, isJSON ? JSON.stringify(template) : template);

  if (process.env.NODE_ENV == 'development') {
    logger.log(msg.created);
  }
};

module.exports = createFile;
