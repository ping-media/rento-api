const router = require("express").Router();
const Authentication = require("../../../middlewares/Authentication");
const OptionalAuthentication = require("../../../middlewares/OptionalAuthentication");
const { toActor } = require("../../../utils/roles.util");
const { getQuote } = require("../services/bookingQuote.service");
const {
  createBookingFromRequest,
  readInput,
} = require("../services/bookingCreate.service");

const handle = (action, message) => async (req, res) => {
  try {
    const data = await action(req);
    return res.json({ status: 200, success: true, message, data });
  } catch (error) {
    if (!error.status) console.error("Booking route error:", error);
    return res.json({
      status: error.status || 500,
      success: false,
      message: error.status ? error.message : "Something went wrong",
    });
  }
};

router.post(
  "/bookings/quote",
  OptionalAuthentication,
  handle(async ({ body, user }) => {
    const input = readInput(body, toActor(user, body.source), {
      requireUser: false,
    });
    const { price, gst, addOns, addOnOptions, coupon } = await getQuote(input);
    // await buildQuote(input);
    return { price, gst, addOns, addOnOptions, coupon };
  }, "Price calculated"),
);

router.post(
  "/bookings/create",
  Authentication,
  handle(
    ({ body, user }) =>
      createBookingFromRequest({ body, user: toActor(user, body.source) }),
    "Booking created",
  ),
);

module.exports = router;
