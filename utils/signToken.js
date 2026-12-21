const jwt = require('jsonwebtoken');
const { getJwtSigningKey } = require('./authConfig');

const signToken = (expiresIn) => {
  const token = jwt.sign({ app: 'flame' }, getJwtSigningKey(), {
    expiresIn,
    algorithm: 'HS256',
  });
  return token;
};

module.exports = signToken;
