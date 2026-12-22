const router = require("express").Router();
const Authentication = require("../../../middlewares/StaffAuthentication");
const { adminOnly } = require("../../../middlewares/AdminCheck");
const {
  getTransferVehicles,
  previewTransfer,
  confirmTransfer,
} = require("../services/stationTransfer.service");

const guard = [Authentication, adminOnly];

router.post("/station-transfer/vehicles", guard, getTransferVehicles);
router.post("/station-transfer/preview", guard, previewTransfer);
router.post("/station-transfer/confirm", guard, confirmTransfer);

module.exports = router;
