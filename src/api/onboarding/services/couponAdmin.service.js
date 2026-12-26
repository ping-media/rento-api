const Coupon = require("../../../db/schemas/onboarding/coupons.schema");
const History = require("../../../db/schemas/onboarding/couponHistory.schema");
const { runInTransaction } = require("../../../utils/db/runInTransaction");
const { BookingError } = require("../../../utils/booking/bookingError");
const { addHistory, syncStatus, isLimited } = require("./couponUsage.service");
const User = require("../../../db/schemas/onboarding/user.schema");
const { escapeRegex } = require("../../../utils/normalizeIndianPhone");

const actor = (user) => ({ id: user.id, name: user.firstName ?? null });

const createCoupon = async (body, user, session) => {
  const { couponName, discount, discountType, isCouponActive } = body;
  const count = Number(body.couponCount);

  if (!couponName || !(Number(discount) > 0) || !discountType) {
    throw new BookingError("Required fields are missing");
  }
  if (!Number.isInteger(count) || (count !== -1 && count < 1)) {
    throw new BookingError("Coupon count must be -1 or more than 0");
  }
  if (await Coupon.exists({ couponName: couponName.trim() }).session(session)) {
    throw new BookingError("Coupon already exists", 409);
  }

  const [coupon] = await Coupon.create(
    [
      {
        couponName,
        discount,
        discountType,
        isCouponActive: isCouponActive || "active",
        couponCount: count,
        allowedUsersCount: count,
      },
    ],
    { session },
  );
  await addHistory(
    coupon,
    { action: "created", usesAfter: count, by: actor(user) },
    session,
  );
  return coupon;
};

const assertLocked = (coupon, body) => {
  const locked = ["couponName", "discount", "discountType"];
  if (
    locked.some((k) => body[k] && String(body[k]).trim() !== String(coupon[k]))
  ) {
    throw new BookingError("Name and discount cannot change. Make new coupon");
  }
  if (body.couponCount && Number(body.couponCount) !== coupon.couponCount) {
    throw new BookingError("Use add or remove uses to change count");
  }
};

const changeUses = async (coupon, body, user, session) => {
  const change = Number(body.addUses);
  if (!isLimited(coupon)) throw new BookingError("Coupon is unlimited");
  if (!Number.isInteger(change)) {
    throw new BookingError("Enter a whole number");
  }
  if (coupon.allowedUsersCount + change < 0) {
    throw new BookingError("Cannot remove more than uses left");
  }

  const updated = await Coupon.findByIdAndUpdate(
    coupon._id,
    { $inc: { allowedUsersCount: change, couponCount: change } },
    { new: true, session },
  );
  await addHistory(
    updated,
    {
      action: change > 0 ? "usesAdded" : "usesRemoved",
      usesBefore: coupon.allowedUsersCount,
      usesAfter: updated.allowedUsersCount,
      note: body.reason?.trim() || "",
      by: actor(user),
    },
    session,
  );
  await syncStatus(updated, session);
  return updated;
};

const changeStatus = async (coupon, status, user, session) => {
  if (
    status === "active" &&
    isLimited(coupon) &&
    coupon.allowedUsersCount <= 0
  ) {
    throw new BookingError("Add uses first");
  }
  coupon.isCouponActive = status;
  coupon.autoDisabled = false;
  await coupon.save({ session });
  await addHistory(
    coupon,
    { action: "statusChanged", note: status, by: actor(user) },
    session,
  );
  return coupon;
};

// const deleteCoupon = async (coupon, session) => {
//   const used = await History.exists({
//     couponId: coupon._id,
//     action: "used",
//   }).session(session);
//   if (used) throw new BookingError("Used coupon cannot delete. Make inactive");
//   await Coupon.deleteOne({ _id: coupon._id }, { session });
// };

const saveCoupon = (body, user) =>
  runInTransaction(async (session) => {
    if (!body._id) return createCoupon(body, user, session);

    const coupon = await Coupon.findById(body._id).session(session);
    if (!coupon) throw new BookingError("Coupon not found", 404);
    // if (body.deleteRec) return deleteCoupon(coupon, session);
    if (body.deleteRec) {
      throw new BookingError("Coupons cannot be deleted. Make inactive");
    }

    if (body.addUses) return changeUses(coupon, body, user, session);

    assertLocked(coupon, body);
    if (body.isCouponActive && body.isCouponActive !== coupon.isCouponActive) {
      return changeStatus(coupon, body.isCouponActive, user, session);
    }
    return coupon;
  });

const HISTORY_TYPES = {
  usage: ["used", "released"],
  changes: ["created", "usesAdded", "usesRemoved", "statusChanged"],
};
const PERSON_FIELDS = "firstName lastName contact userType";

// booking id, name or phone
const searchFilter = async (search) => {
  const text = escapeRegex(search.trim().replace(/^#/, ""));
  const regex = new RegExp(text, "i");
  const fullName = {
    $concat: ["$firstName", " ", { $ifNull: ["$lastName", ""] }],
  };
  const users = await User.find({
    $or: [
      { contact: regex },
      {
        $expr: { $regexMatch: { input: fullName, regex: text, options: "i" } },
      },
    ],
  })
    .select("_id")
    .limit(500)
    .lean();

  return {
    $or: [
      { bookingNumber: regex },
      { userId: { $in: users.map((user) => user._id) } },
    ],
  };
};

const getCouponHistory = async (
  couponId,
  { page = 1, limit = 25, type = "usage", search = "" },
) => {
  const filter = {
    couponId,
    ...(HISTORY_TYPES[type] && { action: { $in: HISTORY_TYPES[type] } }),
    ...(search.trim() && (await searchFilter(search))),
  };
  const size = Math.min(Number(limit) || 25, 100);

  const [rows, total] = await Promise.all([
    History.find(filter)
      .populate("bookingRef", "bookingId")
      .populate("userId", PERSON_FIELDS)
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * size)
      .limit(size)
      .lean(),
    History.countDocuments(filter),
  ]);

  // admin who made the change
  const actors = await User.find({
    _id: { $in: rows.map((row) => row.by?.id).filter(Boolean) },
  })
    .select(PERSON_FIELDS)
    .lean();
  const actorById = new Map(actors.map((a) => [String(a._id), a]));

  return {
    rows: rows.map((row) => ({
      ...row,
      person: row.userId || actorById.get(row.by?.id) || null,
    })),
    totalPages: Math.ceil(total / size),
    currentPage: Number(page),
  };
};

module.exports = { saveCoupon, getCouponHistory };
