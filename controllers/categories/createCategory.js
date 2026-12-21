const asyncWrapper = require('../../middleware/asyncWrapper');
const Category = require('../../models/Category');
const loadConfig = require('../../utils/loadConfig');
const { resolveBoolean } = require('../../utils/authConfig');

// @desc      Create new category
// @route     POST /api/categories
// @access    Private
const createCategory = asyncWrapper(async (req, res, next) => {
  const { pinCategoriesByDefault: pinCategories } = await loadConfig();

  const category = await Category.create({
    ...req.body,
    isPinned: resolveBoolean(req.body.isPinned, pinCategories),
  });

  res.status(201).json({
    success: true,
    data: category,
  });
});

module.exports = createCategory;
