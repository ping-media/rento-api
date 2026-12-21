const Booking = require("../../../db/schemas/onboarding/booking.schema");
const Station = require("../../../db/schemas/onboarding/station.schema");
const Log = require("../../../db/schemas/onboarding/log");
const MaintenanceRequest = require("../../../db/schemas/onboarding/maintenanceRequest.schema");
const { getVehicleTbl } = require("../models/vehicles.model");
const { createOrderId } = require("../models/booking.model");
const { createPaymentLinkUtil } = require("../models/razorpay.model");
const { timelineFunctionServer } = require("../models/timeline.model");
const {
  sendPushNotificationUsingUserId,
} = require("../../../utils/pushNotification");
const {
  checkVehicleAvailability,
} = require("../../../utils/booking/checkVehicleAvailability");
const {
  checkModelCapacity,
} = require("../../../utils/booking/checkModelCapacity");
const {
  getTransferBlockReason,
  getAdjustmentError,
} = require("../../../utils/booking/transferRules");
const {
  calculateTransferPrice,
  mapAddOns,
} = require("../../../utils/booking/transferPricing");

class TransferError extends Error {}

const handle = (name, fn) => async (req, res) => {
  try {
    const data = await fn(req);
    return res.status(200).json({ success: true, message: "Success", data });
  } catch (error) {
    console.error(name, error);
    if (!(error instanceof TransferError)) {
      await Log({ message: `${name}: ${error.message}`, functionName: name });
    }
    return res.status(200).json({
      success: false,
      message:
        error instanceof TransferError
          ? error.message
          : "Unable to transfer booking. Try again.",
    });
  }
};

const loadContext = async ({ booking_id, stationId }) => {
  if (!booking_id || !stationId)
    throw new TransferError("booking_id and stationId are required.");

  const [booking, station] = await Promise.all([
    Booking.findById(booking_id),
    Station.findOne({ stationId, status: "active" }).lean(),
  ]);

  if (!booking) throw new TransferError("Booking not found.");
  if (!station) throw new TransferError("Station not found or inactive.");
  if (booking.stationId === station.stationId)
    throw new TransferError("Booking is already on this station.");
  if (!station.userId?.length)
    throw new TransferError("New station has no manager.");

  const reason = getTransferBlockReason(booking);
  if (reason) throw new TransferError(reason);

  const openService = await MaintenanceRequest.exists({
    bookingId: booking._id,
    status: { $in: ["pending", "in_progress", "completed"] },
  });
  if (openService) throw new TransferError("Close the service request first.");

  return { booking, station };
};

// old search shift block dates by 5.5h, so re-check with stored IST strings
const keepFree = async (booking, vehicles) => {
  const checks = await Promise.all(
    vehicles.map((v) =>
      checkVehicleAvailability({
        vehicleTableId: v._id,
        BookingStartDateAndTime: booking.BookingStartDateAndTime,
        BookingEndDateAndTime: booking.BookingEndDateAndTime,
        excludeBookingId: booking._id,
      }),
    ),
  );
  return vehicles.filter((_, i) => checks[i].available);
};

// group free vehicles by model. Same model first, else all models
const findModels = async (booking, station) => {
  const result = await getVehicleTbl({
    stationId: station.stationId,
    BookingStartDateAndTime: booking.BookingStartDateAndTime,
    BookingEndDateAndTime: booking.BookingEndDateAndTime,
    excludeBookingId: String(booking._id),
    limit: 200,
  });
  if (result.status === 500) throw new Error(result.message);

  const free = await keepFree(booking, result.data || []);

  // first free vehicle of a model prices that model
  const groups = new Map();
  free.forEach((v) => {
    const key = String(v.vehicleMasterId);
    if (!groups.has(key)) groups.set(key, v);
  });

  const sameKey = String(booking.vehicleMasterId);
  const keys = groups.has(sameKey) ? [sameKey] : [...groups.keys()];

  return {
    sameModelAvailable: groups.has(sameKey),
    models: keys.map((key) => {
      const vehicle = groups.get(key);
      const master = vehicle.vehicleMasterData || {};
      return {
        vehicleMasterId: key,
        vehicleName: master.vehicleName,
        vehicleBrand: master.vehicleBrand,
        vehicleImage: master.vehicleImage,
        vehicle,
      };
    }),
  };
};

const buildQuote = async (body) => {
  const { booking, station } = await loadContext(body);
  const { models } = await findModels(booking, station);
  const model = models.find(
    (m) => m.vehicleMasterId === String(body.newVehicleMasterId),
  );
  if (!model) throw new TransferError("Selected model is not available.");
  const vehicle = model.vehicle;

  let addOns;
  try {
    addOns = mapAddOns(
      booking.bookingPrice.extraAddonDetails,
      station.extraAddOn,
    );
  } catch (error) {
    throw new TransferError(error.message);
  }

  const adjustment = Number(body.adjustment || 0);
  const adjustmentError = getAdjustmentError(booking.bookingPrice, adjustment);
  if (adjustmentError) throw new TransferError(adjustmentError);

  const price = calculateTransferPrice({
    booking,
    vehicle,
    addOns,
    adjustment,
  });
  if (price.newPayable < 0)
    throw new TransferError("Discount is more than booking amount.");
  return { booking, station, vehicle, model, addOns, price };
};

const createExtraPayment = async (booking, amount, typeId) => {
  const order = await createOrderId({
    amount,
    booking_id: booking.bookingId,
    _id: booking._id,
    type: "ChangeVehicle",
    typeId,
    customBookingId: booking.bookingId,
  });
  if (!order?.id) throw new Error("Order not created");

  const link = await createPaymentLinkUtil({
    bookingId: booking._id,
    amount,
    orderId: order.id,
    type: "ChangeVehicle",
    typeId,
    isTimeLine: false,
  });
  return { orderId: order.id, paymentLink: link.paymentLink };
};

const applyPrice = (booking, price, addOns) => {
  const bp = booking.bookingPrice;
  bp.extraAddonDetails = addOns;
  bp.daysBreakdown = price.daysBreakdown;
  bp.appliedPlan = price.appliedPlan;

  // fully paid: old price stays, extra or refund lives in diffAmount
  if (price.mode === "settle") return;

  Object.assign(bp, {
    bookingPrice: price.rental,
    vehiclePrice: price.rental,
    rentAmount: price.rental,
    tax: price.tax,
    extraAddonPrice: price.addOnPrice,
    addonTax: price.addOnTax,
    totalPrice: price.totalPrice + price.adjustment,
    discountTotalPrice: price.discount ? price.newPayable : 0,
    isDiscountZero: price.discount > 0 && price.newPayable === 0,
  });

  if (price.mode === "balance") {
    bp.AmountLeftAfterUserPaid.amount = price.balanceAmount;
  }
};

const notifyManagers = (ids, title, body) =>
  Promise.allSettled(
    ids.map((id) => sendPushNotificationUsingUserId(id, title, body)),
  );

const getTransferVehicles = handle("getTransferVehicles", async (req) => {
  const { booking, station } = await loadContext(req.body);
  const { sameModelAvailable, models } = await findModels(booking, station);
  return {
    sameModelAvailable,
    models: models.map(({ vehicle, ...model }) => model),
  };
});

const previewTransfer = handle("previewTransfer", async (req) => {
  const { price, addOns } = await buildQuote(req.body);
  return { price, addOns };
});

const confirmTransfer = handle("confirmTransfer", async (req) => {
  const { booking, station, vehicle, model, addOns, price } = await buildQuote(
    req.body,
  );

  const capacity = await checkModelCapacity({
    vehicleMasterId: model.vehicleMasterId,
    station,
    BookingStartDateAndTime: booking.BookingStartDateAndTime,
    BookingEndDateAndTime: booking.BookingEndDateAndTime,
    excludeBookingId: booking._id,
  });
  if (!capacity.available) throw new TransferError(capacity.reason);

  const bp = booking.bookingPrice;
  bp.diffAmount = bp.diffAmount || [];
  const id = bp.diffAmount.length + 1;
  const payment = price.extraAmount
    ? await createExtraPayment(booking, price.extraAmount, id)
    : null;

  const oldStationName = booking.stationName;
  const oldManagers = [booking.stationMasterUserId].filter(Boolean);
  const oldVehicleLabel = `${booking.vehicleName}(${booking.vehicleBasic?.vehicleNumber || "--"})`;
  const master = vehicle.vehicleMasterData;

  booking.changeVehicle = {
    vehicleMasterId: booking.vehicleMasterId,
    vehicleTableId: booking.vehicleTableId,
    bookingPrice: { ...bp },
    vehicleName: booking.vehicleName,
    vehicleNumber: booking.vehicleBasic?.vehicleNumber,
  };

  Object.assign(booking, {
    stationId: station.stationId,
    stationName: station.stationName,
    stationMasterUserId: station.userId[0],
    vehicleMasterId: model.vehicleMasterId,
    vehicleAssigned: false,
    vehicleName: master.vehicleName,
    vehicleBrand: master.vehicleBrand,
    vehicleImage: master.vehicleImage,
  });
  booking.set("vehicleTableId", undefined);
  booking.vehicleBasic.vehicleNumber = "unassigned";
  if (price.freeLimit > 0) booking.vehicleBasic.freeLimit = price.freeLimit;
  booking.vehicleBasic.isChanged = true;

  applyPrice(booking, price, addOns);

  // "changedVehicle" keeps old payment flow working
  bp.diffAmount.push({
    id,
    title: "changedVehicle",
    isStationTransfer: true,
    isSameMasterSwap: false,
    fromStation: oldStationName,
    toStation: station.stationName,
    amount: price.extraAmount,
    refundAmount: price.refundAmount,
    oldAmount: price.oldPayable,
    newAmount: price.newPayable,
    adjustment: price.adjustment,
    priceMode: price.mode,
    paymentMethod: price.refundAmount ? "refund" : "",
    orderId: payment?.orderId || "",
    paymentInitiatedDate: Date.now(),
    transactionId: "",
    status: price.extraAmount ? "unpaid" : "paid",
    rideStatus: false,
    newVehicleSnapshot: {
      vehicleTableId: null,
      vehicleMasterId: model.vehicleMasterId,
      vehicleName: master.vehicleName,
      vehicleNumber: "unassigned",
      rentalCost: price.rental,
      tax: price.tax,
      addOnPrice: price.addOnPrice,
      addOnTax: price.addOnTax,
      appliedPlans: vehicle.appliedPlans,
    },
  });

  booking.markModified("bookingPrice");
  booking.markModified("vehicleBasic");
  booking.markModified("changeVehicle");
  await booking.save();

  const route = `${oldStationName} to ${station.stationName}`;

  try {
    await timelineFunctionServer({
      currentBooking_id: booking._id,
      timeLine: [
        {
          title: "Booking Transferred",
          changeToVehicle: `${route}: ${oldVehicleLabel} to ${master.vehicleName}(unassigned)`,
          date: Date.now(),
          paymentAmount: price.extraAmount,
          refundAmount: price.refundAmount,
          oldAmount: price.oldPayable,
          newAmount: price.newPayable,
          adjustment: price.adjustment,
          ...(payment && { PaymentLink: payment.paymentLink }),
          createdBy: { id: req.user.id, firstName: req.user.firstName },
        },
      ],
    });
  } catch (error) {
    console.error("transfer timeline", error.message);
  }

  await notifyManagers(
    [...oldManagers, ...station.userId],
    "Booking transferred",
    `Booking ${booking.bookingId} moved from ${route}.`,
  );

  return { booking, price };
});

module.exports = { getTransferVehicles, previewTransfer, confirmTransfer };
