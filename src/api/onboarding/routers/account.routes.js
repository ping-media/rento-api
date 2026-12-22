const router = require("express").Router();
const accountService = require("../services/account.service");
const auth = require("../../../middlewares/auth/index");
const upload = require("../../../utils/file-upload/file-upload");
const { otpGenerat, verify, softDeleteUser } = require("../models/otp.model");
const { emailOtp } = require("../models/otpSendByEmail");
const Authentication = require("../../../middlewares/StaffAuthentication");
const { getTransactionReport } = require("../models/account.model");
const { adminOnly } = require("../../../middlewares/AdminCheck");
const OptionalAuthentication = require("../../../middlewares/OptionalAuthentication");

// Update User
router.post("/profile", async (req, res) => {
  accountService.updateUser(req, res);
});

router.post("/mobileToken", async (req, res) => {
  accountService.addOrUpdateMobileToken(req, res);
});

router.get("/getAllUsers/report", Authentication, async (req, res) => {
  accountService.getUserExport(req, res);
});

router.get("/getAllUsers", OptionalAuthentication, async (req, res) => {
  accountService.getAllUsers(req, res);
});

router.get("/kyc-status", async (req, res) => {
  accountService.customerKycStatus(req, res);
});

router.get("/admin/getAllUsers", Authentication, async (req, res) => {
  accountService.getAllUsersAdmin(req, res);
});

router.get(
  "/admin/getManagersWithAssignment",
  Authentication,
  accountService.getManagersWithAssignment,
);

router.post("/manager-station", Authentication, async (req, res) => {
  accountService.updateStationInfo(req, res);
});

router.post("/image-upload", upload.single("profileImg"), async (req, res) => {
  accountService.updateImage(req, res);
});

router.post("/signup", OptionalAuthentication, async (req, res) => {
  accountService.saveUser(req, res);
});

router.post("/change-user-profile", Authentication, async (req, res) => {
  accountService.updateUserByAdmin(req, res);
});

router.post(
  "/change-user-role",
  Authentication,
  adminOnly,
  async (req, res) => {
    accountService.changeUserToManager(req, res);
  },
);

router.get("/getAllDataCount", Authentication, async (req, res) => {
  accountService.getAllDataCount(req, res);
});

router.get("/getTransactionReport", Authentication, async (req, res) => {
  getTransactionReport(req, res);
});

// Update image
router.post("/getUsersByContact", async (req, res) => {
  accountService.getUserByContact(req, res);
});

router.post("/otpGenerat", async (req, res) => {
  otpGenerat(req, res);
});

router.post("/delete-account", async (req, res) => {
  softDeleteUser(req, res);
});

router.post("/verifyOtp", async (req, res) => {
  verify(req, res);
});

router.post("/emailOtp", async (req, res) => {
  emailOtp(req, res);
});

module.exports = router;
