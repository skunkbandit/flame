const asyncWrapper = require('../../middleware/asyncWrapper');
const App = require('../../models/App');
const { invalidateHealthCache } = require('../../utils/healthMonitor');

// @desc      Delete app
// @route     DELETE /api/apps/:id
// @access    Public
const deleteApp = asyncWrapper(async (req, res, next) => {
  await App.destroy({
    where: { id: req.params.id },
  });
  invalidateHealthCache();

  res.status(200).json({
    success: true,
    data: {},
  });
});

module.exports = deleteApp;
