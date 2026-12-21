const num = (v) => Number(v || 0);

const getBasePayable = (bp) => {
  if (bp?.isDiscountZero) return 0;
  return num(bp?.discountTotalPrice) || num(bp?.totalPrice);
};

const getEntryDelta = (d) => {
  if (!d) return 0;
  if (d.isStationTransfer)
    return d.priceMode === "settle" ? num(d.newAmount) - num(d.oldAmount) : 0;
  if (d.title !== "changedVehicle") return 0;
  if (num(d.refundAmount) > 0) return -num(d.refundAmount);
  if (num(d.amount) > 0) return num(d.amount);
  const added = num(d.newPendingAmount) - num(d.oldPendingAmount);
  return d.mergedIntoBookingBalance && added > 0 ? added : 0;
};

// full booking total right now: main + earlier changes + extensions
const getBookingTotal = (bp) => {
  const changes = (bp?.diffAmount || []).reduce(
    (sum, d) => sum + getEntryDelta(d),
    0,
  );
  const extensions = (bp?.extendAmount || []).reduce(
    (sum, e) => sum + num(e.amount) + num(e.tax) + num(e.addonTax),
    0,
  );
  return getBasePayable(bp) + changes + extensions;
};

module.exports = { getBookingTotal };
