const express = require('express');
const router = express.Router();
const { toMdiKey, resolveMdiPath } = require('../utils/resolveMdiPath');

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
