const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
// same as your duplicate-booking window, so retry still reach that guard
const PAST_GRACE_MS = 5 * 60 * 1000;

// stored string is IST clock time with fake "Z", so parse it as is
const parseClockTime = (value) => {
  if (typeof value !== "string") return NaN;
  const trimmed = value.trim();
  const shape = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
  if (!shape.test(trimmed)) return NaN;
  return Date.parse(trimmed);
};

// "now" in same fake-Z IST clock
const getNowIstClockMs = () => Date.now() + IST_OFFSET_MS;

const validateBookingDates = (start, end) => {
  const startMs = parseClockTime(start);
  const endMs = parseClockTime(end);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return {
      valid: false,
      message: "Invalid booking date or time. Please select dates again.",
    };
  }

  if (endMs <= startMs) {
    return {
      valid: false,
      message: "Drop date and time must be after pick-up date and time.",
    };
  }

  if (startMs < getNowIstClockMs() - PAST_GRACE_MS) {
    return {
      valid: false,
      message: "Pick-up date and time cannot be in the past.",
    };
  }

  return { valid: true, startMs, endMs };
};

module.exports = { validateBookingDates };
