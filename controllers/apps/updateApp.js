const asyncWrapper = require('../../middleware/asyncWrapper');
const App = require('../../models/App');
const ErrorResponse = require('../../utils/ErrorResponse');
const { attachIconPath } = require('../../utils/resolveMdiPath');
const { invalidateHealthCache } = require('../../utils/healthMonitor');

// @desc      Update app
// @route     PUT /api/apps/:id
// @access    Public
const updateApp = asyncWrapper(async (req, res, next) => {
  let app = await App.findOne({
    where: { id: req.params.id },
  });

  if (!app) {
    return next(
      new ErrorResponse(
        `App with the id of ${req.params.id} was not found`,
        404
      )
    );
  }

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

  app = await app.update(body);
  invalidateHealthCache();

  res.status(200).json({
    success: true,
    data: attachIconPath(app),
  });
});

module.exports = updateApp;
