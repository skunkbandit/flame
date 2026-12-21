const crypto = require('crypto');
const fs = require('fs');
const { getDataDir, dataPath } = require('../dataDir');

const Logger = require('../Logger');
const logger = new Logger();

const initSecret = () => {
  if (process.env.SECRET) {
    return;
  }

  const dataDir = getDataDir();
  const secretFullPath = dataPath('.secret');

  if (fs.existsSync(secretFullPath)) {
    const storedSecret = fs.readFileSync(secretFullPath, 'utf-8').trim();

    if (storedSecret) {
      try {
        fs.chmodSync(secretFullPath, 0o600);
      } catch {}

      process.env.SECRET = storedSecret;
      logger.log(`Loaded JWT secret from ${secretFullPath}`);

      return;
    }
  }

  const secret = crypto.randomBytes(32).toString('hex');
  process.env.SECRET = secret;

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  fs.writeFileSync(secretFullPath, secret, { mode: 0o600 });
  logger.log(`Generated new JWT secret and saved to ${secretFullPath}`);
};

module.exports = initSecret;
