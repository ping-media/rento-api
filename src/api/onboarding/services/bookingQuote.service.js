const { getVehicleTblData } = require("../models/vehicles.model");
const { applyCoupon } = require("../models/coupon.model");
const {
  calculatePrice,
  getBookingDays,
  calculateAddOns,
} = require("../../../utils/booking/priceCalculator");
const { BookingError } = require("../../../utils/booking/bookingError");

// same engine as website search, so rent always matches the listing
const findAvailableVehicle = async ({ vehicleTableId, start, end }) => {
  const result = await getVehicleTblData({
    _id: vehicleTableId,
    BookingStartDateAndTime: start,
    BookingEndDateAndTime: end,
  });
  const vehicle = result?.data?.availableVehicles?.[0];

  if (!vehicle) {
    throw new BookingError(
      result?.status === 400
        ? result.message
        : "Vehicle is not available for these dates",
    );
  }
  if (!(Number(vehicle.totalRentalCost) > 0)) {
    throw new BookingError("Unable to calculate price for this vehicle", 500);
  }
  return vehicle;
};

const pickAddOns = (station, addOnIds = []) =>
  [...new Set(addOnIds.map(String))].map((id) => {
    const addOn = station?.extraAddOn?.find(
      (a) => String(a._id) === id && a.status !== "inactive",
    );
    if (!addOn) throw new BookingError("Selected add-on is not available");
    return addOn;
  });

// coupon cuts rent only
const resolveCoupon = async (couponName, rent) => {
  if (!couponName) return { discount: 0, couponId: "", couponName: "" };

  const result = await applyCoupon({ couponName, totalAmount: rent });
  if (result.status !== 200) throw new BookingError(result.message);

  return {
    discount: result.data.discount,
    couponId: String(result.data.coupon._id),
    couponName,
  };
};

const priceRequest = async ({
  rent,
  station,
  gstPercentage,
  start,
  end,
  addOnIds,
  couponName,
}) => {
  const addOns = pickAddOns(station, addOnIds);
  const coupon = await resolveCoupon(couponName, rent);

  const days = getBookingDays(start, end);
  const isGstActive = station?.isGstActive === "active";

  const price = calculatePrice({
    rent,
    days,
    addOns,
    discount: coupon.discount,
    isGstActive,
    gstPercentage,
  });

  // for display only, not saved in booking
  const gst = {
    percentage: isGstActive ? Number(gstPercentage) || 0 : 0,
    addOns: calculateAddOns(addOns, days, isGstActive).lines.filter(
      (line) => line.tax > 0,
    ),
  };

  return {
    price,
    gst,
    addOns,
    coupon: { couponName: coupon.couponName, couponId: coupon.couponId },
  };
};

const buildQuote = async (input) => {
  const vehicle = await findAvailableVehicle(input);
  const quote = await priceRequest({
    ...input,
    rent: vehicle.totalRentalCost,
    station: vehicle.stationData,
    gstPercentage: vehicle.vehicleMasterData?.gstPercentage,
  });

  return { ...quote, vehicle };
};

module.exports = { priceRequest, buildQuote };
