// const { updateCouponCount } = require("../api/onboarding/models/coupon.model");
const Log = require("../api/onboarding/models/Logs.model");
const {
  takeCouponUse,
} = require("../api/onboarding/services/couponUsage.service");

// const updateCouponUsage = async (bookingData) => {
//   try {
//     const couponId = bookingData?.discountCuopon?.couponId?.trim();

//     if (couponId) {
//       await updateCouponCount({
//         _id: couponId,
//       });
//     }
//   } catch (error) {
//     console.error("Failed to update coupon usage:", error);

//     await Log({
//       message: error?.message,
//       functionName: "updateCouponUsage",
//     });
//   }
// };

const updateCouponUsage = async (booking) => {
  if (!booking?._id) return;
  try {
    await takeCouponUse(booking);
  } catch (error) {
    console.error("Failed to update coupon usage:", error);
    await Log({ message: error?.message, functionName: "updateCouponUsage" });
  }
};

module.exports = {
  updateCouponUsage,
};
