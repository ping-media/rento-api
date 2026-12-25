const Coupon = require("../../../db/schemas/onboarding/coupons.schema");
const History = require("../../../db/schemas/onboarding/couponHistory.schema");
const Booking = require("../../../db/schemas/onboarding/booking.schema");
const { runInTransaction } = require("../../../utils/db/runInTransaction");

const isLimited = (coupon) => coupon.couponCount !== -1;

const addHistory = (coupon, data, session) =>
  History.create(
    [{ couponId: coupon._id, couponName: coupon.couponName, ...data }],
    { session },
  );

// active state follows uses left
const syncStatus = async (coupon, session) => {
  if (!isLimited(coupon)) return;
  const turnOff =
    coupon.allowedUsersCount <= 0 && coupon.isCouponActive === "active";
  const turnOn = coupon.allowedUsersCount > 0 && coupon.autoDisabled;
  if (!turnOff && !turnOn) return;

  const isCouponActive = turnOff ? "inActive" : "active";
  await Coupon.updateOne(
    { _id: coupon._id },
    { $set: { isCouponActive, autoDisabled: turnOff } },
    { session },
  );
  await addHistory(
    coupon,
    { action: "statusChanged", note: `Auto ${isCouponActive}` },
    session,
  );
};

const releaseRow = async (row, note, session) => {
  const marked = await History.updateOne(
    { _id: row._id, released: false },
    { $set: { released: true } },
    { session },
  );
  if (!marked.modifiedCount) return; // give back only once

  let coupon = await Coupon.findById(row.couponId).session(session);
  if (!coupon) return;

  let uses = {};
  // over limit rows never took a use
  if (isLimited(coupon) && !row.overLimit) {
    coupon = await Coupon.findByIdAndUpdate(
      coupon._id,
      { $inc: { allowedUsersCount: 1 } },
      { new: true, session },
    );
    uses = {
      usesBefore: coupon.allowedUsersCount - 1,
      usesAfter: coupon.allowedUsersCount,
    };
  }

  await addHistory(
    coupon,
    {
      action: "released",
      bookingRef: row.bookingRef,
      bookingNumber: row.bookingNumber,
      userId: row.userId,
      discountAmount: row.discountAmount,
      note,
      ...uses,
    },
    session,
  );
  await syncStatus(coupon, session);
};

// safe to call many times for same booking
const takeCouponUse = (booking) =>
  runInTransaction(async (session) => {
    const couponId = booking.discountCuopon?.couponId?.toString().trim();
    const row = await History.findOne({
      bookingRef: booking._id,
      action: "used",
      released: false,
    }).session(session);

    if (row && String(row.couponId) === couponId) return;
    if (row) await releaseRow(row, "Coupon changed", session);
    if (!couponId) return;

    const coupon = await Coupon.findById(couponId).session(session);
    if (!coupon) return;

    let updated = coupon;
    let uses = {};
    let overLimit = false;

    if (isLimited(coupon)) {
      const taken = await Coupon.findOneAndUpdate(
        { _id: coupon._id, allowedUsersCount: { $gt: 0 } },
        { $inc: { allowedUsersCount: -1 } },
        { new: true, session },
      );
      overLimit = !taken;
      if (taken) {
        updated = taken;
        uses = {
          usesBefore: taken.allowedUsersCount + 1,
          usesAfter: taken.allowedUsersCount,
        };
      }
    }

    await addHistory(
      updated,
      {
        action: "used",
        bookingRef: booking._id,
        bookingNumber: booking.bookingId,
        userId: booking.userId,
        discountAmount: booking.bookingPrice?.discountPrice || 0,
        overLimit,
        ...uses,
      },
      session,
    );
    await syncStatus(updated, session);
  });

const releaseCancelledCouponUses = async () => {
  const rows = await History.aggregate([
    { $match: { action: "used", released: false } },
    {
      $lookup: {
        from: Booking.collection.name,
        localField: "bookingRef",
        foreignField: "_id",
        as: "booking",
      },
    },
    {
      $match: {
        $or: [
          { "booking.bookingStatus": "canceled" },
          { "booking.rideStatus": "canceled" },
        ],
      },
    },
    { $limit: 100 },
  ]);

  for (const row of rows) {
    await runInTransaction((session) =>
      releaseRow(row, "Booking cancelled", session),
    );
  }
  return rows.length;
};

module.exports = {
  takeCouponUse,
  releaseCancelledCouponUses,
  addHistory,
  syncStatus,
  isLimited,
};
