const DAY_MS = 24 * 60 * 60 * 1000;
const num = (v) => Number(v || 0);

const getBookingDays = (start, end) =>
  Math.max(1, Math.ceil((new Date(end) - new Date(start)) / DAY_MS));

// swap old station add-ons with new station rates (match by name)
const mapAddOns = (oldAddOns = [], stationAddOns = []) =>
  oldAddOns.map((old) => {
    const name = String(old.name).toLowerCase();
    const match = stationAddOns.find(
      (a) => a.status !== "inactive" && a.name === name,
    );
    if (!match) throw new Error(`Add-on "${old.name}" not on new station.`);
    return { ...match, _id: String(match._id) };
  });

// same math as admin create booking
const getAddOnTotals = (addOns, days) =>
  addOns.reduce(
    (acc, item) => {
      const raw = num(item.amount) * days;
      const base =
        item.maxAmount > 0 ? Math.min(raw, num(item.maxAmount)) : raw;
      const tax =
        item.gstStatus === "active"
          ? Math.round((base * num(item.gstPercentage)) / 100)
          : 0;
      return { price: acc.price + base + tax, tax: acc.tax + tax };
    },
    { price: 0, tax: 0 },
  );

const getPayable = (bp) => {
  if (bp.isDiscountZero) return 0;
  return num(bp.discountTotalPrice) || num(bp.totalPrice);
};

const getTransfers = (bp) =>
  (bp.diffAmount || []).filter((d) => d.isStationTransfer);

const getPaidSoFar = (booking) => {
  const bp = booking.bookingPrice;
  const left = bp.AmountLeftAfterUserPaid;
  let paid = 0;

  if (num(bp.userPaid) > 0) {
    paid = num(bp.userPaid) + (left?.status === "paid" ? num(left.amount) : 0);
  } else if (booking.paymentStatus === "paid") {
    paid = getPayable(bp);
  }

  return getTransfers(bp).reduce(
    (sum, d) =>
      sum + (d.status === "paid" ? num(d.amount) : 0) - num(d.refundAmount),
    paid,
  );
};

const calculateTransferPrice = ({
  booking,
  vehicle,
  addOns,
  adjustment = 0,
}) => {
  const bp = booking.bookingPrice;
  const days = getBookingDays(
    booking.BookingStartDateAndTime,
    booking.BookingEndDateAndTime,
  );
  const rental = Math.round(num(vehicle.totalRentalCost));
  const tax = Math.round(num(vehicle.tax));
  const addOn = getAddOnTotals(addOns, days);

  const totalPrice = rental + tax + addOn.price + addOn.tax;
  const discount = num(bp.discountPrice);
  const newPayable = Math.max(totalPrice - discount, 0) + adjustment;
  const oldPayable = getTransfers(bp).at(-1)?.newAmount ?? getPayable(bp);
  const paid = getPaidSoFar(booking);

  const left = bp.AmountLeftAfterUserPaid;
  const hasBalance = left?.status === "unpaid" && num(left.amount) > 0;

  // balance  = collect at counter
  // reprice  = nothing paid yet, rewrite price
  // settle   = fully paid, take extra or refund
  const mode = hasBalance ? "balance" : paid <= 0 ? "reprice" : "settle";
  const gap = newPayable - paid;

  const planKm = (vehicle.appliedPlans || []).reduce(
    (sum, p) => sum + num(p.kmLimit) * num(p.count || 1),
    0,
  );
  const dayKm = (vehicle._daysBreakdown || []).reduce(
    (sum, d) => sum + num(d.kmLimit),
    0,
  );

  return {
    mode,
    rental,
    tax,
    addOnPrice: addOn.price,
    addOnTax: addOn.tax,
    totalPrice,
    discount,
    adjustment,
    freeLimit: planKm + dayKm,
    daysBreakdown: vehicle._daysBreakdown || [],
    appliedPlan: vehicle.appliedPlans || [],
    oldPayable,
    newPayable,
    paid,
    difference: newPayable - oldPayable,
    extraAmount: mode === "settle" && gap > 0 ? gap : 0,
    refundAmount: mode !== "reprice" && gap < 0 ? -gap : 0,
    balanceAmount: mode === "balance" ? Math.max(gap, 0) : 0,
  };
};

module.exports = { calculateTransferPrice, mapAddOns };
