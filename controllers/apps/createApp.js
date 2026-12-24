const asyncWrapper = require('../../middleware/asyncWrapper');
const App = require('../../models/App');
const loadConfig = require('../../utils/loadConfig');
const { resolveBoolean } = require('../../utils/authConfig');
const { attachIconPath } = require('../../utils/resolveMdiPath');
const { invalidateHealthCache } = require('../../utils/healthMonitor');

// @desc      Create new app
// @route     POST /api/apps
// @access    Private
const createApp = asyncWrapper(async (req, res, next) => {
  const { pinAppsByDefault } = await loadConfig();

  let body = { ...req.body };

  if (body.icon) {
    body.icon = body.icon.trim();
  }

  if (typeof body.aliases === 'string') {
    body.aliases = body.aliases.trim();
  }

  if (typeof body.group === 'string') {
    body.group = body.group.trim();
  }

  if (req.file) {
    body.icon = req.file.filename;
  }

  const app = await App.create({
    ...body,
    isPinned: resolveBoolean(body.isPinned, pinAppsByDefault),
  });
  invalidateHealthCache();

  res.status(201).json({
    success: true,
    data: attachIconPath(app),
  });
});

module.exports = createApp;
