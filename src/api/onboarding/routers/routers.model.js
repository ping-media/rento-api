const express = require("express");

const loginRoute = require("./login.router");
const accountRoute = require("./account.routes");
const vehicleRoute = require("./vehicle.router");
const RazorPayRoute = require("./razorpay.routes");
const MobileTokenRoute = require("./mobile-token.routes");
const UserReviewRoute = require("./user-review.routes");
const AttendanceRoute = require("./attendance.routes");
const MaintenanceRoute = require("./maintenance.routes");
const LogRoute = require("./log.routes");
const StationTransferRoute = require("./stationTransfer.routes");
const InvoicePartsRoute = require("./invoiceParts.routes");
const BookingRoute = require("./booking.routes");
const CouponRoute = require("./coupon.routes");

const router = express();

router.use("/api", loginRoute);
router.use("/api", accountRoute);
router.use("/api", vehicleRoute);
router.use("/api", RazorPayRoute);
router.use("/api", MobileTokenRoute);
router.use("/api", UserReviewRoute);
router.use("/api", MaintenanceRoute);
router.use("/api", AttendanceRoute);
router.use("/api", LogRoute);
router.use("/api", StationTransferRoute);
router.use("/api", InvoicePartsRoute);
router.use("/api", BookingRoute);
router.use("/api", CouponRoute);

module.exports = router;
