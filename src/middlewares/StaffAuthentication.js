const Authentication = require("./Authentication");
const { isStaff } = require("../utils/roles.util");

const staffOnly = (req, res, next) => {
  if (!isStaff(req.user)) {
    return res.status(200).json({
      success: false,
      status: 403,
      message: "Only staff is allowed",
    });
  }
  next();
};

module.exports = [Authentication, staffOnly];
