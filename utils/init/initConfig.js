const { copyFile, mkdir, readFile, writeFile } = require('fs/promises');
const { join } = require('path');
const checkFileExists = require('../checkFileExists');
const initialConfig = require('./initialConfig.json');
const { getDataDir, dataPath } = require('../dataDir');

const initConfig = async () => {
  await mkdir(getDataDir(), { recursive: true });
  const configPath = dataPath('config.json');
  const configExists = await checkFileExists(configPath);

  if (!configExists) {
    await copyFile(join(__dirname, 'initialConfig.json'), configPath);
  }

  const existingConfig = await readFile(configPath, 'utf-8');
  const parsedConfig = JSON.parse(existingConfig);

  // Add new config pairs if necessary
  for (let key in initialConfig) {
    if (!Object.keys(parsedConfig).includes(key)) {
      parsedConfig[key] = initialConfig[key];
    }
  }

  await writeFile(configPath, JSON.stringify(parsedConfig));
};

module.exports = initConfig;
