const jwt = require("jsonwebtoken");
const { getRequestToken } = require("../utils/authCookie.util");
require("dotenv").config();

const Authentication = (req, res, next) => {
  // const { token } = req.headers;
  const token = getRequestToken(req);
  if (!token) {
    return res
      .status(401)
      .json({ message: "Authentication token is required" });
  }
  try {
    const decoded = jwt.verify(token, process.env.BCRYPT_TOKEN);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

module.exports = Authentication;
