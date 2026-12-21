const asyncWrapper = require('../../middleware/asyncWrapper');
const ErrorResponse = require('../../utils/ErrorResponse');
const jwt = require('jsonwebtoken');
const { getJwtSigningKey } = require('../../utils/authConfig');

// @desc      Verify token
// @route     POST /api/auth/validate
// @access    Public
const validate = asyncWrapper(async (req, res, next) => {
  try {
    jwt.verify(req.body.token, getJwtSigningKey(), { algorithms: ['HS256'] });

    res.status(200).json({
      success: true,
      data: { token: { isValid: true } },
    });
  } catch (err) {
    return next(new ErrorResponse('Token expired', 401));
  }
});

module.exports = validate;
