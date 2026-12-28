const { randomInt } = require("crypto");
const Booking = require("../../../db/schemas/onboarding/booking.schema");
const Station = require("../../../db/schemas/onboarding/station.schema");
const User = require("../../../db/schemas/onboarding/user.schema");
const VehicleTable = require("../../../db/schemas/onboarding/vehicle-table.schema");
const { booking: insertBooking } = require("../models/vehicles.model");
const { timelineFunctionServer } = require("../models/timeline.model");
const {
  buildQuote,
  getTripFilter,
  findUnpaidBooking,
  quoteUnpaidBooking,
} = require("./bookingQuote.service");
const { settlePayment, toResponse } = require("./bookingPayment.service");
const { splitPayment } = require("../../../utils/booking/priceCalculator");
const {
  checkModelCapacity,
} = require("../../../utils/booking/checkModelCapacity");
const {
  validateBookingDates,
} = require("../../../utils/bookingDateValidation");
const { checkStationWeeklyOff } = require("../../../utils/stationWeeklyOff");
const { isStaff } = require("../../../utils/roles.util");
const { BookingError } = require("../../../utils/booking/bookingError");
const { runInTransaction } = require("../../../utils/db/runInTransaction");

const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;
const PAYMENT_METHODS = ["online", "partiallyPay", "cash"];

const toStoredDate = (value) => String(value || "").replace(".000Z", "Z");

// pick only what we trust from the client
// const readInput = (body, user) => {
const readInput = (body, user, { requireUser = true } = {}) => {
  // website login and cookie must be same person
  if (
    user &&
    !isStaff(user) &&
    body.userId &&
    String(body.userId) !== String(user.id)
  ) {
    throw new BookingError("Session mismatch. Please login again.", 403);
  }
  const input = {
    vehicleTableId: body.vehicleTableId,
    start: toStoredDate(body.BookingStartDateAndTime),
    end: toStoredDate(body.BookingEndDateAndTime),
    addOnIds: Array.isArray(body.addOnIds) ? body.addOnIds : [],
    couponName: String(body.couponName || "").trim(),
    paymentMethod: body.paymentMethod,
    userId: isStaff(user) ? body.userId : user?.id,
  };

  //   if (!input.vehicleTableId || !input.userId) {
  if (!input.vehicleTableId || (requireUser && !input.userId)) {
    throw new BookingError("Required fields missing");
  }
  const dates = validateBookingDates(input.start, input.end);
  if (!dates.valid) throw new BookingError(dates.message);

  return input;
};

const assertCustomer = async (userId) => {
  const customer = await User.findById(userId);
  if (!customer) throw new BookingError("Customer not found", 404);
  if (customer.isDeleted) throw new BookingError("User account is deleted");
  if (customer.status !== "active") {
    throw new BookingError(
      "User account is inactive. Please contact support.",
      403,
    );
  }
};

const assertPaymentMethod = (station, method, user) => {
  if (!PAYMENT_METHODS.includes(method)) {
    throw new BookingError("Select payment method first!");
  }
  if (method === "partiallyPay" && station.payments?.partiallyPay !== true) {
    throw new BookingError("Station does not accept partial payment!");
  }
  if (method === "cash" && !isStaff(user) && station.payments?.cash !== true) {
    throw new BookingError("Station does not accept cash payment!");
  }
};

const isSameRequest = (booking, price, method) => {
  const old = booking.bookingPrice;
  return (
    booking.paymentMethod === method &&
    old.totalPrice === price.totalPrice &&
    old.discountTotalPrice === price.discountTotalPrice
  );
};

const getPayable = (method, bookingPrice, payableAmount) =>
  method === "partiallyPay" ? bookingPrice.userPaid : payableAmount;

const getPlanFields = (vehicle) => {
  const appliedPlan = vehicle.appliedPlans || [];
  return {
    rentAmount: vehicle.perDayCost,
    isPackageApplied: appliedPlan.length > 0,
    appliedPlan,
    daysBreakdown: vehicle._daysBreakdown || vehicle.daysBreakdown || [],
  };
};

const getFreeLimit = ({ appliedPlan, daysBreakdown }) =>
  appliedPlan.reduce(
    (sum, p) => sum + Number(p.kmLimit || 0) * Number(p.count || 1),
    0,
  ) + daysBreakdown.reduce((sum, d) => sum + Number(d.kmLimit || 0), 0);

const hasOrderId = (booking) =>
  Boolean(booking.paymentgatewayOrderId) &&
  booking.paymentgatewayOrderId !== "NA";

const getAddOnKey = (list = []) =>
  list
    .map((item) => String(item._id))
    .sort()
    .join();

const isSameChoice = (booking, addOns, coupon) =>
  getAddOnKey(booking.bookingPrice.extraAddonDetails) === getAddOnKey(addOns) &&
  String(booking.discountCuopon?.couponId || "") ===
    String(coupon.couponId || "");

// unpaid booking for same trip: change add-on, coupon or method
const reuseBooking = async ({ existing, input, station, session }) => {
  const { price, gst, addOns, coupon } = await quoteUnpaidBooking({
    booking: existing,
    input,
    station,
  });
  const { payableAmount, ...priceFields } = price;
  const bookingPrice = {
    ...existing.bookingPrice, // plan and day list stay
    ...priceFields,
    ...splitPayment(
      payableAmount,
      input.paymentMethod,
      station.payments?.partiallyPayPercentage,
    ),
    extraAddonDetails: addOns,
    gstPercentage: gst.percentage,
  };

  const isCash = input.paymentMethod === "cash";
  if (
    isSameRequest(existing, price, input.paymentMethod) &&
    isSameChoice(existing, addOns, coupon) &&
    (isCash || hasOrderId(existing))
  ) {
    return {
      response: toResponse(
        existing,
        getPayable(input.paymentMethod, existing.bookingPrice, payableAmount),
        isCash ? "" : existing.paymentgatewayOrderId,
      ),
    };
  }

  return settlePayment({
    booking: existing,
    bookingPrice,
    payableAmount,
    discountCuopon: coupon,
    paymentMethod: input.paymentMethod,
    session,
  });
};
// // unpaid booking for same trip: reprice with today's rate
// const reuseBooking = async ({ existing, input, station, session }) => {
//   const { vehicle, price, gst, addOns, coupon } = await buildQuote(input);
//   const { payableAmount, ...priceFields } = price;
//   const bookingPrice = {
//     ...existing.bookingPrice,
//     ...priceFields,
//     gstPercentage: gst.percentage,
//     ...getPlanFields(vehicle),
//     ...splitPayment(
//       payableAmount,
//       input.paymentMethod,
//       station.payments?.partiallyPayPercentage,
//     ),
//     extraAddonDetails: addOns,
//   };

//   const isCash = input.paymentMethod === "cash";
//   if (
//     isSameRequest(existing, price, input.paymentMethod) &&
//     (isCash || hasOrderId(existing))
//   ) {
//     return {
//       response: toResponse(
//         existing,
//         getPayable(input.paymentMethod, existing.bookingPrice, payableAmount),
//         isCash ? "" : existing.paymentgatewayOrderId,
//       ),
//     };
//   }

//   return settlePayment({
//     booking: existing,
//     bookingPrice,
//     payableAmount,
//     discountCuopon: coupon,
//     paymentMethod: input.paymentMethod,
//     session,
//   });
// };

const buildBookingData = ({ input, quote, user, source }) => {
  const { vehicle, price, addOns, coupon } = quote;
  const { payableAmount, ...priceFields } = price;
  const staff = isStaff(user);
  const planFields = getPlanFields(vehicle);

  return {
    userId: input.userId,
    vehicleMasterId: vehicle.vehicleMasterId,
    vehicleTableId: staff ? input.vehicleTableId : undefined,
    vehicleAssigned: staff,
    vehicleImage: vehicle.vehicleImage,
    vehicleBrand: vehicle.vehicleBrand,
    vehicleName: vehicle.vehicleName,
    stationName: vehicle.stationName,
    BookingStartDateAndTime: input.start,
    BookingEndDateAndTime: input.end,
    bookingPrice: {
      ...priceFields,
      gstPercentage: quote.gst.percentage,
      ...splitPayment(
        payableAmount,
        input.paymentMethod,
        vehicle.stationData.payments?.partiallyPayPercentage,
      ),
      ...planFields,
      extraAddonDetails: addOns,
      extendAmount: [],
    },
    vehicleBasic: {
      refundableDeposit: vehicle.refundableDeposit,
      speedLimit: vehicle.speedLimit,
      vehicleNumber: staff
        ? vehicle.vehicleDetails?.[0]?.vehicleNumber
        : "unassigned",
      freeLimit: getFreeLimit(planFields) || vehicle.freeKms,
      lateFee: vehicle.lateFee,
      extraKmCharge: vehicle.extraKmsCharges,
      startRide: randomInt(1000, 10000),
      endRide: 0,
    },
    discountCuopon: coupon,
    extendBooking: { oldBooking: [], transactionIds: [] },
    bookedFrom: staff ? "admin" : source === "app" ? "app" : "web",
    paymentMethod: input.paymentMethod,
    // save function needs both
    payInitFrom: "NA",
    paySuccessId: "NA",
    bookingStatus: "pending",
    paymentStatus: "pending",
    rideStatus: "pending",
  };
};

const createNewBooking = async ({ input, user, source, session }) => {
  const quote = await buildQuote(input);
  const { vehicle } = quote;

  const capacity = await checkModelCapacity({
    vehicleMasterId: vehicle.vehicleMasterId,
    station: vehicle.stationData,
    BookingStartDateAndTime: input.start,
    BookingEndDateAndTime: input.end,
    session,
  });
  if (!capacity.available) throw new BookingError(capacity.reason);

  const inserted = await insertBooking({
    ...buildBookingData({ input, quote, user, source }),
    session,
  });
  if (inserted.status !== 200) {
    throw new BookingError(inserted.message, inserted.status);
  }
  const booking = inserted.data;

  const settled = await settlePayment({
    booking,
    bookingPrice: booking.bookingPrice,
    payableAmount: quote.price.payableAmount,
    discountCuopon: quote.coupon,
    paymentMethod: input.paymentMethod,
    session,
  });

  return {
    response: settled.response,
    afterCommit: async () => {
      await timelineFunctionServer({
        userId: booking.userId,
        bookingId: booking.bookingId,
        currentBooking_id: booking._id,
        isStart: true,
        timeLine: [
          {
            title: "Booking Created",
            date: Date.now(),
            bookingEndDateAndTime: input.end,
            ...(isStaff(user) && {
              createdBy: { id: user.id, firstName: user.firstName ?? null },
            }),
          },
        ],
      });
      await settled.afterCommit();
    },
  };
};

const createBookingFromRequest = async ({ body, user }) => {
  const input = readInput(body, user);
  await assertCustomer(input.userId);

  const table = await VehicleTable.findById(input.vehicleTableId).lean();
  if (!table) throw new BookingError("Vehicle not found", 404);

  const station = await Station.findOne({ stationId: table.stationId }).lean();
  if (!station) throw new BookingError("Invalid station");
  assertPaymentMethod(station, input.paymentMethod, user);

  const weeklyOff = checkStationWeeklyOff(station, input.start);
  if (weeklyOff.isOff) throw new BookingError(weeklyOff.message);

  // const sameTrip = {
  //   userId: input.userId,
  //   vehicleMasterId: table.vehicleMasterId,
  //   stationId: table.stationId,
  //   BookingStartDateAndTime: input.start,
  //   BookingEndDateAndTime: input.end,
  // };
  const sameTrip = getTripFilter(input, table);

  const { response, afterCommit } = await runInTransaction(async (session) => {
    // one booking at a time per station
    await Station.updateOne(
      { _id: station._id },
      { $inc: { bookingLock: 1 } },
      { session, timestamps: false },
    );

    // const existing = await Booking.findOne({
    //   ...sameTrip,
    //   $or: [
    //     { bookingStatus: "pending", paymentStatus: "pending" },
    //     {
    //       bookingStatus: "done",
    //       paymentMethod: "cash",
    //       paymentStatus: "pending",
    //       rideStatus: "pending",
    //     },
    //   ],
    // })
    //   .session(session)
    //   .lean();
    const existing = await findUnpaidBooking(sameTrip, session);
    if (existing) {
      return reuseBooking({ existing, input, station, session });
    }

    // already booked: nothing to pay again
    const recent = await Booking.findOne({
      ...sameTrip,
      bookingStatus: { $ne: "canceled" },
      createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
    })
      .session(session)
      .lean();
    if (recent) return { response: toResponse(recent, 0) };

    return createNewBooking({ input, user, source: body.source, session });
  });

  // booking is saved; a failed message must not fail the request
  try {
    await afterCommit?.();
  } catch (error) {
    console.error("After booking task failed:", error);
  }

  return response;
};

module.exports = { createBookingFromRequest, readInput };
