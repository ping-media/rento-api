const Booking = require("../../db/schemas/onboarding/booking.schema");

const resolveSecurityDeposit = (submitted, current) => {
  const currentDeposit = Number(current) || 0;

  if (
    submitted === undefined ||
    submitted === null ||
    `${submitted}`.trim() === ""
  ) {
    return { value: currentDeposit };
  }

  const value = Number(submitted);

  if (!Number.isFinite(value) || value < currentDeposit) {
    return { error: `Security deposit cannot be less than ₹${currentDeposit}` };
  }

  return { value };
};

const saveSecurityDeposit = async (booking, value) => {
  await Booking.updateOne(
    { _id: booking._id },
    { $set: { "vehicleBasic.refundableDeposit": value } },
  );
  // keep in memory too, the WhatsApp message reads from this object
  booking.vehicleBasic.refundableDeposit = value;
};

module.exports = { resolveSecurityDeposit, saveSecurityDeposit };
