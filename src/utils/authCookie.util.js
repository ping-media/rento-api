const { generateAuthToken, TOKEN_EXPIRY_SECONDS } = require("./token.util");

const TOKEN_COOKIE_NAME = "token"; // admin and manager
const USER_COOKIE_NAME = "user_token"; // customer
const MAX_AGE = TOKEN_EXPIRY_SECONDS * 1000; // matches JWT expiry

const baseOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
});

const isCustomerSite = (req) =>
  (process.env.CUSTOMER_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .includes(req.headers.origin);

const getRequestToken = (req) => {
  const name = isCustomerSite(req) ? USER_COOKIE_NAME : TOKEN_COOKIE_NAME;
  return req.cookies?.[name] || req.headers.token;
};

const setCookie = (res, name, token) =>
  res.cookie(name, token, { ...baseOptions(), maxAge: MAX_AGE });

const setAuthCookie = (res, token) => setCookie(res, TOKEN_COOKIE_NAME, token);

const startUserSession = (res, user) => {
  const token = generateAuthToken(user);
  setCookie(res, USER_COOKIE_NAME, token);
  return token;
};

const clearAuthCookie = (res) =>
  res.clearCookie(TOKEN_COOKIE_NAME, baseOptions());

const clearUserCookie = (res) =>
  res.clearCookie(USER_COOKIE_NAME, baseOptions());

module.exports = {
  TOKEN_COOKIE_NAME,
  getRequestToken,
  setAuthCookie,
  startUserSession,
  clearAuthCookie,
  clearUserCookie,
};
