const TOKEN_COOKIE_NAME = "token";

const baseOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
});

// maxAge matches the JWT expiry (43200m)
const setAuthCookie = (res, token) =>
  res.cookie(TOKEN_COOKIE_NAME, token, {
    ...baseOptions(),
    maxAge: 43200 * 60 * 1000,
  });

// clearCookie only works if path/secure/sameSite match the ones used to set it
const clearAuthCookie = (res) =>
  res.clearCookie(TOKEN_COOKIE_NAME, baseOptions());

module.exports = { TOKEN_COOKIE_NAME, setAuthCookie, clearAuthCookie };
