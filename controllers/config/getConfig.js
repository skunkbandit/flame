const asyncWrapper = require('../../middleware/asyncWrapper');
const loadConfig = require('../../utils/loadConfig');
const { REDACTED_SECRET_MASK } = require('../../utils/authConfig');

// @desc      Get config
// @route     GET /api/config
// @access    Public (sensitive fields redacted when unauthenticated)
const getConfig = asyncWrapper(async (req, res, next) => {
  const config = await loadConfig();

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization-Flame');

  const data = req.isAuthenticated
    ? config
    : {
        ...config,
        WEATHER_API_KEY: config.WEATHER_API_KEY ? REDACTED_SECRET_MASK : '',
        lat: 0,
        long: 0,
        dockerHost: '',
      };

  res.status(200).json({
    success: true,
    data,
  });
});

module.exports = getConfig;
