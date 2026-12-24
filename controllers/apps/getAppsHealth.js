const asyncWrapper = require('../../middleware/asyncWrapper');
const { getHealthSnapshot } = require('../../utils/healthMonitor');

// @desc      Get cached/probed reachability for saved pinned apps (when enableHealthChecks is enabled)
// @route     GET /api/apps/health
// @access    Public (private apps and diagnostic reasons omitted when unauthenticated)
const getAppsHealth = asyncWrapper(async (req, res) => {
  const snapshot = await getHealthSnapshot({
    isAuthenticated: Boolean(req.isAuthenticated),
  });

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization-Flame');

  res.status(200).json({
    success: true,
    data: snapshot,
  });
});

module.exports = getAppsHealth;
