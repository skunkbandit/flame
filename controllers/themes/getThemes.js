const asyncWrapper = require('../../middleware/asyncWrapper');
const File = require('../../utils/File');
const { dataPath } = require('../../utils/dataDir');

// @desc      Get themes file
// @route     GET /api/themes
// @access    Public
const getThemes = asyncWrapper(async (req, res, next) => {
  const file = new File(dataPath('themes.json'));
  const content = JSON.parse(file.read());

  res.status(200).json({
    success: true,
    data: content.themes,
  });
});

module.exports = getThemes;
