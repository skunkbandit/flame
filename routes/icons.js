const express = require('express');
const router = express.Router();
const {
  toMdiKey,
  resolveMdiPath,
  searchMdiIcons,
} = require('../utils/resolveMdiPath');

router.get('/', (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const limit = req.query.limit !== undefined ? req.query.limit : 24;
  const results = searchMdiIcons(query, limit);

  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.status(200).json({
    success: true,
    data: results,
  });
});

router.get('/:name', (req, res) => {
  const name = String(req.params.name || '').trim();
  const key = toMdiKey(name);
  const iconPath = resolveMdiPath(key);

  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).json({
    success: true,
    data: {
      icon: key,
      path: iconPath,
    },
  });
});

module.exports = router;
