const { readFile } = require('fs/promises');
const checkFileExists = require('../utils/checkFileExists');
const initConfig = require('../utils/init/initConfig');
const { dataPath } = require('./dataDir');

const loadConfig = async () => {
  const configPath = dataPath('config.json');
  const configExists = await checkFileExists(configPath);

  if (!configExists) {
    await initConfig();
  }

  const config = await readFile(configPath, 'utf-8');
  const parsedConfig = JSON.parse(config);

  return parsedConfig;
};

module.exports = loadConfig;
