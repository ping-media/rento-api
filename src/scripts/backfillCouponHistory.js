require("dotenv").config();
const mongoose = require("mongoose");
const Booking = require("../db/schemas/onboarding/booking.schema");
const Coupon = require("../db/schemas/onboarding/coupons.schema");
const History = require("../db/schemas/onboarding/couponHistory.schema");
const run = async () => {
  await mongoose.connect(process.env.DB_URL);
  await History.init();

  const coupons = await Coupon.find().lean();
  const byId = new Map(coupons.map((c) => [String(c._id), c]));

  const cursor = Booking.find({
    "discountCuopon.couponId": { $exists: true, $nin: ["", null] },
    bookingStatus: { $nin: ["pending", "canceled"] },
    rideStatus: { $ne: "canceled" },
  })
    .lean()
    .cursor();

  let added = 0;
  for await (const booking of cursor) {
    const coupon = byId.get(String(booking.discountCuopon.couponId).trim());
    if (!coupon) continue;
    const key = {
      bookingRef: booking._id,
      couponId: coupon._id,
      action: "used",
    };
    if (await History.exists(key)) continue;

    await History.insertMany(
      [
        {
          ...key,
          couponName: coupon.couponName,
          bookingNumber: booking.bookingId,
          userId: booking.userId,
          discountAmount: booking.bookingPrice?.discountPrice || 0,
          backfilled: true,
          createdAt: booking.createdAt,
          updatedAt: booking.createdAt,
        },
      ],
      { timestamps: false },
    );
    added += 1;
  }

  // coupons already at 0 but still active
  const off = await Coupon.updateMany(
    {
      couponCount: { $ne: -1 },
      allowedUsersCount: { $lte: 0 },
      isCouponActive: "active",
    },
    { $set: { isCouponActive: "inActive", autoDisabled: true } },
  );

  console.log(
    `History added: ${added}, coupons turned off: ${off.modifiedCount}`,
  );
  await mongoose.disconnect();
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
