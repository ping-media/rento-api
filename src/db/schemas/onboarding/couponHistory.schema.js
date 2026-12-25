const mongoose = require("mongoose");
const { Schema, Types } = mongoose;

const couponHistorySchema = new Schema(
  {
    couponId: { type: Types.ObjectId, ref: "coupon", required: true },
    couponName: String,
    action: {
      type: String,
      required: true,
      enum: [
        "created",
        "used",
        "released",
        "usesAdded",
        "usesRemoved",
        "statusChanged",
      ],
    },
    bookingRef: { type: Types.ObjectId, ref: "booking" },
    bookingNumber: String,
    userId: { type: Types.ObjectId, ref: "User" },
    discountAmount: Number,
    usesBefore: Number,
    usesAfter: Number,
    overLimit: { type: Boolean, default: false },
    released: { type: Boolean, default: false },
    backfilled: { type: Boolean, default: false },
    note: String,
    by: { id: String, name: String },
  },
  { timestamps: true },
);

// one live "used" row per booking and coupon
couponHistorySchema.index(
  { bookingRef: 1, couponId: 1 },
  {
    unique: true,
    partialFilterExpression: { action: "used", released: false },
  },
);
couponHistorySchema.index({ couponId: 1, createdAt: -1 });

module.exports = mongoose.model("couponHistory", couponHistorySchema);
