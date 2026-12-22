const { getNowAsStoredIst } = require("../vehicleAvailabilityWindow.util");

const getTransferBlockReason = (booking) => {
  const bp = booking.bookingPrice;
  const diffs = bp.diffAmount || [];

  if (booking.rideStatus !== "pending")
    return "Ride already started or closed.";
  if (booking.bookingStatus === "canceled") return "Booking is canceled.";
  if (booking.BookingEndDateAndTime <= getNowAsStoredIst())
    return "Booking time is over.";
  if (booking.bookingStatus === "extended" || bp.extendAmount?.length)
    return "Extended booking cannot be transferred.";
  if (booking.paymentMethod === "online" && booking.paymentStatus === "pending")
    return "Online payment is still pending.";
  if (diffs.some((d) => d.status === "unpaid"))
    return "Settle pending payment first.";
  if (
    diffs.some(
      (d) =>
        d.title === "changedVehicle" &&
        !d.isStationTransfer &&
        !d.isSameMasterSwap,
    )
  )
    return "Booking has a priced vehicle change. Transfer not supported.";

  return null;
};

const hasCoupon = (bp) =>
  Number(bp.discountPrice || 0) > 0 || Boolean(bp.isDiscountZero);

const getAdjustmentError = (bp, adjustment) => {
  if (!Number.isInteger(adjustment))
    return "Charges/Discount must be a whole number.";
  if (adjustment < 0 && hasCoupon(bp))
    return "Coupon already applied. Extra discount not allowed.";
  return null;
};

module.exports = { getTransferBlockReason, getAdjustmentError };
