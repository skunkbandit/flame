const initConfig = require('./initConfig');
const initFiles = require('./initFiles');
const initDockerSecrets = require('./initDockerSecrets');
const initSecret = require('./initSecret');
const normalizeTheme = require('./normalizeTheme');
const { assertValidPasswordConfig } = require('../authConfig');

const initApp = async () => {
  initDockerSecrets();
  assertValidPasswordConfig();
  initSecret();
  await initFiles();
  await initConfig();
  await normalizeTheme();
};

module.exports = initApp;
