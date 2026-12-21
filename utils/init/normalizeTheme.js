const { readFile, writeFile } = require('fs/promises');
const { join } = require('path');
const { dataPath } = require('../dataDir');

const normalizeTheme = async () => {
  const configPath = dataPath('config.json');
  // open main config file
  const configFile = await readFile(configPath, 'utf8');
  const config = JSON.parse(configFile);

  // open default themes file
  const themesFile = await readFile(join(__dirname, 'themes.json'), 'utf8');
  const { themes } = JSON.parse(themesFile);

  // find theme
  const theme = themes.find((t) => t.name === config.defaultTheme);

  if (theme) {
    // save theme in new format
    // PAB - primary;accent;background
    const { primary: p, accent: a, background: b } = theme.colors;
    const normalizedTheme = `${p};${a};${b}`;

    await writeFile(
      configPath,
      JSON.stringify({ ...config, defaultTheme: normalizedTheme })
    );
  }
};

module.exports = normalizeTheme;
