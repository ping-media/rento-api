const {
  setAuthCookie,
  TOKEN_COOKIE_NAME,
} = require("../../../utils/authCookie.util");
const {
  loginUser,
  guestLogin,
  verifyOtp,
  resendOtp,
  adminLogin,
  updateProfile,
  updateNotificationsSettings,
  getNotificationsSettings,
  refreshToken,
  logout,
  changePassword,
} = require("../models/login.model");

exports.adminLogin = async (req, res) => {
  try {
    const result = await adminLogin(req.body);
    if (result.status === 200 && result.token) setAuthCookie(res, result.token);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

// exports.adminLogin = async (req, res) => {
//   try {
//     const result = await adminLogin(req.body);

//     if (result.status !== 200) {
//       return res.status(result.status).json({
//         status: result.status,
//         message: result.message,
//       });
//     }

//     // Refresh token goes in an HttpOnly cookie — JS cannot access this
//     res.cookie("refreshToken", result.refreshToken, {
//       httpOnly: true,
//       secure: process.env.NODE_ENV === "production", // HTTPS only in prod
//       sameSite: "strict",
//       maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
//     });

//     return res.status(200).json({
//       status: 200,
//       message: result.message,
//       accessToken: result.accessToken, // short lived, stored in memory on frontend
//       data: result.data,
//       Station: result.Station,
//     });
//   } catch (err) {
//     return res.status(400).json({
//       message: err.message,
//       name: err.name,
//       stack: err.stack,
//       status: 400,
//     });
//   }
// };

exports.refreshToken = async (req, res) => {
  try {
    const result = await refreshToken(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.logout = async (req, res) => {
  try {
    const result = await logout(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const { id } = req.user;
    const result = await updateProfile({ ...req.body, _id: id });
    if (result?.token && req.cookies?.[TOKEN_COOKIE_NAME]) {
      setAuthCookie(res, result.token);
    }
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { id } = req.user;
    const result = await changePassword({ ...req.body, _id: id });
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.loginUser = async (req, res) => {
  try {
    const result = await loginUser(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.guestLogin = async (req, res) => {
  try {
    let ip = req.ip || req.connection.remoteAddress;

    // If the application is behind a proxy or load balancer like Nginx, use the `X-Forwarded-For` header
    ip = req.headers["x-forwarded-for"] || ip;

    // 'x-forwarded-for' header may return multiple IP addresses in the format: "client IP, proxy 1 IP, proxy 2 IP"
    // Therefore, the client IP is the first one in the list
    ip = ip.split(",")[0].trim();
    const result = await guestLogin(ip);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const result = await verifyOtp(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.resendOtp = async (req, res) => {
  try {
    const result = await resendOtp(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.updateNotificationsSettings = async (req, res) => {
  try {
    req.body["userId"] = req.user.id;
    const result = await updateNotificationsSettings(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getNotificationsSettings = async (req, res) => {
  try {
    const result = await getNotificationsSettings(req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};
