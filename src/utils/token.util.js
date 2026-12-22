const JWT = require("jsonwebtoken");

const { BCRYPT_TOKEN } = process.env;

const TOKEN_EXPIRY_SECONDS = 20 * 24 * 60 * 60; // 20 days

const generateAuthToken = (user) =>
  JWT.sign(
    {
      id: user._id,
      userType: user.userType,
      firstName: user.firstName,
    },
    BCRYPT_TOKEN,
    { expiresIn: TOKEN_EXPIRY_SECONDS },
  );

module.exports = { generateAuthToken, TOKEN_EXPIRY_SECONDS };
