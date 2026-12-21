const { join, resolve } = require('path');

const ROOT_DIR = resolve(__dirname, '..');

const getDataDir = () => {
  if (process.env.FLAME_DATA_DIR) {
    return resolve(process.env.FLAME_DATA_DIR);
  }

  return join(ROOT_DIR, 'data');
};

const dataPath = (...segments) => join(getDataDir(), ...segments);

module.exports = {
  ROOT_DIR,
  getDataDir,
  dataPath,
};
