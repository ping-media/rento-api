const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Current IST wall time, formatted like the stored values: "2025-02-15T17:00:00Z"
const getNowAsStoredIst = () =>
  new Date(Date.now() + IST_OFFSET_MS).toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * Decides which date range to use for MAINTENANCE checks when starting a ride.
 * All values are strings in the stored format, so comparisons are string to string.
 * - now before booking start: original booking window
 * - now between start and end: now -> booking end
 * - now after booking end: now -> now (only current maintenance blocks)
 */
const getMaintenanceCheckWindow = ({
  bookingStart,
  bookingEnd,
  now = getNowAsStoredIst(),
}) => {
  if (now < bookingStart) {
    return { startDate: bookingStart, endDate: bookingEnd };
  }

  if (now < bookingEnd) {
    return { startDate: now, endDate: bookingEnd };
  }

  return { startDate: now, endDate: now };
};

module.exports = { getMaintenanceCheckWindow, getNowAsStoredIst };
