const jwt = require('jsonwebtoken');
const { getJwtSigningKey } = require('../utils/authConfig');

const auth = (req, res, next) => {
  const authHeader = req.header('Authorization-Flame');
  let token;
  let tokenIsValid = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }

  if (token) {
    try {
      jwt.verify(token, getJwtSigningKey(), { algorithms: ['HS256'] });
      tokenIsValid = true;
    } catch {}
  }

  req.isAuthenticated = tokenIsValid;

  next();
};

module.exports = auth;
