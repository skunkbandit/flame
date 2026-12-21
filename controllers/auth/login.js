const asyncWrapper = require('../../middleware/asyncWrapper');
const ErrorResponse = require('../../utils/ErrorResponse');
const signToken = require('../../utils/signToken');
const {
  verifyPassword,
  parseTokenDurationSeconds,
} = require('../../utils/authConfig');
const {
  recordLoginFailure,
  clearLoginFailures,
} = require('../../middleware/loginRateLimit');

// @desc      Login user
// @route     POST /api/auth/
// @access    Public
const login = asyncWrapper(async (req, res, next) => {
  const { password, duration } = req.body;

  if (!verifyPassword(password)) {
    recordLoginFailure(req);
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  const durationSeconds = parseTokenDurationSeconds(duration);

  if (durationSeconds === null) {
    return next(
      new ErrorResponse(
        'Invalid session duration (expected positive duration up to 30d)',
        400
      )
    );
  }

  clearLoginFailures(req);
  const token = signToken(durationSeconds);

  res.status(200).json({
    success: true,
    data: { token },
  });
});

module.exports = login;
