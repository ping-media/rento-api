const router = require("express").Router();
const Authentication = require("../../../middlewares/Authentication");
const { adminOnly } = require("../../../middlewares/AdminCheck");
const { handle } = require("../../../utils/routeHandler");
const {
  saveCoupon,
  getCouponHistory,
} = require("../services/couponAdmin.service");

router.post(
  "/createCoupon",
  Authentication,
  adminOnly,
  handle(({ body, user }) => saveCoupon(body, user), "Coupon saved"),
);

router.get(
  "/coupons/:id/history",
  Authentication,
  adminOnly,
  handle(
    ({ params, query }) => getCouponHistory(params.id, query),
    "Data fetched successfully",
  ),
);

module.exports = router;
