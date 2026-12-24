const asyncWrapper = require('../../middleware/asyncWrapper');
const loadConfig = require('../../utils/loadConfig');
const { writeFile } = require('fs/promises');
const { dataPath } = require('../../utils/dataDir');
const { REDACTED_SECRET_MASK } = require('../../utils/authConfig');
const { invalidateHealthCache } = require('../../utils/healthMonitor');

// @desc      Update config
// @route     PUT /api/config/
// @access    Private
const updateConfig = asyncWrapper(async (req, res, next) => {
  const existingConfig = await loadConfig();
  const updates = { ...req.body };

  if (updates.WEATHER_API_KEY === REDACTED_SECRET_MASK) {
    updates.WEATHER_API_KEY = existingConfig.WEATHER_API_KEY;
  }

  const newConfig = {
    ...existingConfig,
    ...updates,
  };

  await writeFile(dataPath('config.json'), JSON.stringify(newConfig));
  invalidateHealthCache();

  res.status(200).send({
    success: true,
    data: newConfig,
  });
});

module.exports = updateConfig;
