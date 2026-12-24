const Booking = require("../../db/schemas/onboarding/booking.schema");
const VehicleTable = require("../../db/schemas/onboarding/vehicle-table.schema");

const checkModelCapacity = async ({
  vehicleMasterId,
  station,
  BookingStartDateAndTime,
  BookingEndDateAndTime,
  excludeBookingId,
  session = null,
}) => {
  const totalActiveUnits = await VehicleTable.countDocuments({
    vehicleMasterId,
    stationId: station.stationId,
    vehicleStatus: "active",
  }).session(session);

  const conflictingBookings = await Booking.countDocuments({
    _id: { $ne: excludeBookingId },
    vehicleMasterId,
    stationName: station.stationName,
    bookingStatus: { $ne: "canceled" },
    rideStatus: { $ne: "completed" },
    paymentStatus: {
      $in: ["paid", "partially_paid", "partiallyPay", "pending"],
    },
    $or: [
      { rideStatus: "ongoing" },
      {
        BookingStartDateAndTime: { $lt: BookingEndDateAndTime },
        BookingEndDateAndTime: { $gt: BookingStartDateAndTime },
      },
    ],
  }).session(session);

  return conflictingBookings < totalActiveUnits
    ? { available: true }
    : {
        available: false,
        reason: "No vehicles available at this station for these dates.",
      };
};

module.exports = { checkModelCapacity };
