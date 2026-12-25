const MAX_TRIES = 5;
const MAX_SENDS = 5;
const RESEND_WAIT_MS = 30 * 1000;
const WINDOW_MS = 60 * 60 * 1000;

// returns { error } or { fields } to save with new OTP
const checkSendLimit = (record) => {
  const now = Date.now();
  if (record?.lastSentAt && now - record.lastSentAt < RESEND_WAIT_MS) {
    return { error: "Please wait 30 seconds before asking new OTP" };
  }

  const inWindow =
    record?.windowStartedAt && now - record.windowStartedAt < WINDOW_MS;
  if (inWindow && record.sendCount >= MAX_SENDS) {
    return { error: "Too many OTP requests. Try again after 1 hour" };
  }

  return {
    fields: {
      attempts: 0,
      lastSentAt: new Date(now),
      sendCount: inWindow ? record.sendCount + 1 : 1,
      windowStartedAt: inWindow ? record.windowStartedAt : new Date(now),
    },
  };
};

module.exports = { MAX_TRIES, checkSendLimit };
