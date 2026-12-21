const express = require('express');
const router = express.Router();
const { auth, requireAuth } = require('../middleware');
const { exportBundle, importBundle } = require('../controllers/backup');

router.get('/export', auth, requireAuth, exportBundle);
router.post('/import', auth, requireAuth, importBundle);

module.exports = router;
