const Booking = require("../../../db/schemas/onboarding/booking.schema");
const Log = require("../models/Logs.model");
const { createOrderId } = require("../models/booking.model");
const { timelineFunctionServer } = require("../models/timeline.model");
const { updateCouponUsage } = require("../../../helper/updateCouponCount");
const {
  sendPushNotificationUsingUserId,
} = require("../../../utils/pushNotification");
const { sendMessageAfterBooking } = require("../../../utils/index");
const { BookingError } = require("../../../utils/booking/bookingError");

const addTimeline = (booking, title, extra = {}) =>
  timelineFunctionServer({
    currentBooking_id: booking._id,
    timeLine: [{ title, date: Date.now(), ...extra }],
  });

const notifyBooked = async (booking) => {
  await sendPushNotificationUsingUserId(
    booking.userId,
    "Ride Confirmed!",
    "Your ride is successfully booked. Get ready to pick up your vehicle on time!",
  );
  const sent = await sendMessageAfterBooking(booking.bookingId);
  if (!sent?.success) {
    await Log({ message: sent?.message, functionName: "createBooking" });
  }
};

const toResponse = (booking, payableAmount, orderId = "") => ({
  _id: booking._id,
  booking_id: booking._id,
  bookingId: booking.bookingId,
  orderId,
  payableAmount,
});

const save = (booking, fields, session) =>
  Booking.findByIdAndUpdate(booking._id, { $set: fields }, { session });

// DB writes now, messages only after commit
const settlePayment = async ({
  booking,
  bookingPrice,
  payableAmount,
  discountCuopon,
  paymentMethod,
  session,
}) => {
  const common = { bookingPrice, discountCuopon };
  // confirmed cash booking already counted coupon
  const countCoupon = () =>
    updateCouponUsage({ ...booking, discountCuopon, bookingPrice });
  //   const isCouponCounted =
  //     booking.paymentMethod === "cash" && booking.bookingStatus === "done";
  //   const countCoupon = () =>
  //     !isCouponCounted && updateCouponUsage({ discountCuopon });

  if (payableAmount === 0) {
    await save(
      booking,
      {
        ...common,
        paymentMethod: "online",
        bookingStatus: "done",
        paymentStatus: "paid",
        paymentInitiatedDate: Date.now(),
      },
      session,
    );
    return { response: toResponse(booking, 0), afterCommit: countCoupon };
  }

  if (paymentMethod === "cash") {
    await save(
      booking,
      {
        ...common,
        paymentMethod,
        payInitFrom: "cash",
        bookingStatus: "done",
        paymentStatus: "pending",
        paymentInitiatedDate: Date.now(),
        paymentgatewayOrderId: "",
      },
      session,
    );
    return {
      response: toResponse(booking, payableAmount),
      afterCommit: async () => {
        await addTimeline(booking, "Pay Later", {
          paymentAmount: payableAmount,
        });
        await countCoupon();
        await notifyBooked(booking);
      },
    };
  }

  const amount =
    paymentMethod === "partiallyPay" ? bookingPrice.userPaid : payableAmount;
  const order = await createOrderId({
    amount,
    booking_id: booking.bookingId,
    _id: booking._id,
    type: paymentMethod === "partiallyPay" ? "partiallyPay" : "",
    customBookingId: booking.bookingId,
  });
  // throw = full rollback
  if (order?.status !== "created") {
    throw new BookingError("Failed to initiate payment", 500);
  }

  await save(
    booking,
    {
      ...common,
      paymentMethod,
      payInitFrom: "Razorpay",
      bookingStatus: "pending",
      paymentStatus: "pending",
      paymentInitiatedDate: order.created_at,
      paymentgatewayOrderId: order.id,
      paymentgatewayReceiptId: order.receipt,
    },
    session,
  );

  return {
    response: toResponse(booking, amount, order.id),
    afterCommit: () => addTimeline(booking, "Payment Initiated"),
  };
};

module.exports = { settlePayment, toResponse };
