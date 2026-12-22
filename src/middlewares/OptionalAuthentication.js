const jwt = require("jsonwebtoken");
const { getRequestToken } = require("../utils/authCookie.util");
require("dotenv").config();

const OptionalAuthentication = (req, res, next) => {
  const token = getRequestToken(req);

  req.user = null;

  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.BCRYPT_TOKEN);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

module.exports = OptionalAuthentication;
