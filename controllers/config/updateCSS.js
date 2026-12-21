const asyncWrapper = require('../../middleware/asyncWrapper');
const File = require('../../utils/File');
const fs = require('fs');
const { getDataDir, dataPath } = require('../../utils/dataDir');

// @desc      Update custom CSS file
// @route     PUT /api/config/0/css
// @access    Private
const updateCSS = asyncWrapper(async (req, res, next) => {
  fs.mkdirSync(getDataDir(), { recursive: true });
  const file = new File(dataPath('flame.css'));
  file.write(typeof req.body.styles === 'string' ? req.body.styles : '', false);

  res.status(200).json({
    success: true,
    data: {},
  });
});

module.exports = updateCSS;
