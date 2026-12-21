const fs = require('fs');
const { getSecrets } = require('docker-secret');
const Logger = require('../Logger');
const logger = new Logger();

const FILE_SECRET_ENVS = ['PASSWORD', 'SECRET'];

const initDockerSecrets = () => {
  try {
    const secrets = getSecrets();

    for (const property in secrets) {
      const upperProperty = property.toUpperCase();

      process.env[upperProperty] = secrets[property];

      logger.log(`${upperProperty} was overwritten with docker secret value`);
    }
  } catch (e) {
    logger.log(`Failed to initialize docker secrets. Error: ${e}`, 'ERROR');
  }

  for (const key of FILE_SECRET_ENVS) {
    const fileVar = `${key}_FILE`;
    const filePath = process.env[fileVar];

    if (filePath) {
      const value = fs.readFileSync(filePath, 'utf-8').trim();
      process.env[key] = value;
      logger.log(`${key} was loaded from ${fileVar}`);
    }
  }
};

module.exports = initDockerSecrets;
