const JWT = require("jsonwebtoken");

const { BCRYPT_TOKEN } = process.env;

const TOKEN_EXPIRY = "43200m";

const generateAuthToken = (user) =>
  JWT.sign(
    {
      id: user._id,
      userType: user.userType,
      firstName: user.firstName,
    },
    BCRYPT_TOKEN,
    { expiresIn: TOKEN_EXPIRY },
  );

module.exports = { generateAuthToken };
