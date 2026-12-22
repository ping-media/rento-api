const router = require("express").Router();
const Authentication = require("../../../middlewares/StaffAuthentication");
const { getInvoiceParts } = require("../models/invoiceParts.model");

router.get("/invoice-parts", Authentication, async (req, res) => {
  const result = await getInvoiceParts(req.query.bookingId);
  return res.status(200).json(result);
});

module.exports = router;
