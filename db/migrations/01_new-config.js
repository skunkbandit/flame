const fs = require('fs');
const { readFile, writeFile, mkdir } = require('fs/promises');
const { join } = require('path');
const normalizeTheme = require('../../utils/init/normalizeTheme');
const { getDataDir, dataPath } = require('../../utils/dataDir');

const up = async (query) => {
  await mkdir(getDataDir(), { recursive: true });
  const configPath = dataPath('config.json');
  const initialConfigPath = join(__dirname, '../../utils/init/initialConfig.json');

  const initialRaw = await readFile(initialConfigPath, 'utf-8');
  const parsedNewConfig = JSON.parse(initialRaw);

  if (fs.existsSync(configPath)) {
    const currentRaw = await readFile(configPath, 'utf-8');
    Object.assign(parsedNewConfig, JSON.parse(currentRaw));
  }

  const existingConfig = await query.sequelize.query(
    'SELECT `key`, `value`, `valueType` FROM `config`',
    { type: query.sequelize.QueryTypes.SELECT }
  );

  for (let pair of existingConfig) {
    const { key, value, valueType } = pair;

    let newValue = value;

    if (valueType == 'number') {
      newValue = parseFloat(value);
    } else if (valueType == 'boolean') {
      newValue = value == 1;
    }

    parsedNewConfig[key] = newValue;
  }

  await writeFile(configPath, JSON.stringify(parsedNewConfig));
  await normalizeTheme();

  await query.dropTable('config');
};

const down = async (query) => {};

module.exports = {
  up,
  down,
};
