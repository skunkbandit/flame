const fs = require('fs');
const { join } = require('path');
const express = require('express');
const { errorHandler } = require('./middleware');
const { dataPath } = require('./utils/dataDir');

const api = express();

if (process.env.TRUST_PROXY) {
  api.set(
    'trust proxy',
    process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY
  );
}

// Serve user custom CSS directly from data volume so /app/public stays read-only
api.get('/flame.css', (req, res) => {
  const cssPath = dataPath('flame.css');
  res.type('text/css');

  if (fs.existsSync(cssPath)) {
    return res.sendFile(cssPath);
  }

  return res.send('');
});

// Static files
api.use(express.static(join(__dirname, 'public')));
api.use('/uploads', (req, res, next) =>
  express.static(dataPath('uploads'))(req, res, next)
);
api.get(/^\/(?!api)/, (req, res) => {
  res.sendFile(join(__dirname, 'public/index.html'));
});

// Body parser
api.use(express.json({ limit: '1mb' }));

// Link controllers with routes
api.use('/api/apps', require('./routes/apps'));
api.use('/api/config', require('./routes/config'));
api.use('/api/weather', require('./routes/weather'));
api.use('/api/categories', require('./routes/category'));
api.use('/api/bookmarks', require('./routes/bookmark'));
api.use('/api/queries', require('./routes/queries'));
api.use('/api/auth', require('./routes/auth'));
api.use('/api/themes', require('./routes/themes'));
api.use('/api/icons', require('./routes/icons'));
api.use('/api/backup', require('./routes/backup'));

// Custom error handler
api.use(errorHandler);

module.exports = api;
