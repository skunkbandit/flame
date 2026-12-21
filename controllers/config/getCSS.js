const asyncWrapper = require('../../middleware/asyncWrapper');
const File = require('../../utils/File');
const fs = require('fs');
const { dataPath } = require('../../utils/dataDir');

// @desc      Get custom CSS file
// @route     GET /api/config/0/css
// @access    Public
const getCSS = asyncWrapper(async (req, res, next) => {
  const cssPath = dataPath('flame.css');
  const content = fs.existsSync(cssPath) ? new File(cssPath).read() : '';

  res.status(200).json({
    success: true,
    data: content,
  });
});

module.exports = getCSS;
