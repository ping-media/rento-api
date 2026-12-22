const DAY_MS = 24 * 60 * 60 * 1000;
const num = (v) => Number(v || 0);

const countDays = (start, end) =>
  start && end
    ? Math.max(1, Math.ceil((new Date(end) - new Date(start)) / DAY_MS))
    : null;

const getVehicleLabel = (booking) =>
  `${booking.vehicleName || "--"} (${booking.vehicleBasic?.vehicleNumber || "--"})`;

// paid changes not yet on any invoice
const getBillableChanges = (bp) => {
  const diffs = Array.isArray(bp?.diffAmount) ? bp.diffAmount : [];
  const lastMerged = diffs
    .filter(
      (d) =>
        d?.title === "changedVehicle" &&
        d?.mergedIntoBookingBalance &&
        num(d.newAmount) > num(d.oldAmount),
    )
    .at(-1);

  return diffs
    .map((d, index) => {
      if (!d || d.invoiceNumber) return null;
      // repriced transfers already live inside the main price
      if (d.isStationTransfer && d.priceMode !== "settle") return null;

      let value = d.status === "paid" ? num(d.amount) - num(d.refundAmount) : 0;
      if (d === lastMerged) value += num(d.newAmount) - num(d.oldAmount);
      if (!value) return null;

      return {
        index,
        label: `${d.isStationTransfer ? "Station transfer" : "Vehicle change"} (${
          value > 0 ? "extra paid" : "refund"
        })`,
        amount: value,
      };
    })
    .filter(Boolean);
};

// extra charge / discount the admin typed on station transfer
const getTransferAdjustment = (bp) => {
  const last = (bp?.diffAmount || [])
    .filter((d) => d?.isStationTransfer)
    .at(-1);
  return ["reprice", "balance"].includes(last?.priceMode)
    ? num(last.adjustment)
    : 0;
};

const sum = (items) => items.reduce((total, i) => total + i.amount, 0);

const buildMainSummary = (booking, { includeChanges }) => {
  const bp = booking.bookingPrice || {};
  const end =
    bp.extendAmount?.[0]?.originalBookingEndDateAndTime ||
    booking.BookingEndDateAndTime;

  const rent = num(bp.bookingPrice);
  const addOns = num(bp.extraAddonPrice);
  const adjustment = getTransferAdjustment(bp);
  const totalPrice = num(bp.totalPrice);
  const tax = Math.max(totalPrice - rent - addOns - adjustment, 0);

  let discount = 0;
  if (bp.isDiscountZero) discount = totalPrice;
  else if (num(bp.discountTotalPrice) > 0)
    discount = Math.max(totalPrice - num(bp.discountTotalPrice), 0);

  const changes = includeChanges ? getBillableChanges(bp) : [];
  const items = [
    { label: "Rent", amount: rent },
    ...(addOns ? [{ label: "Add-ons", amount: addOns }] : []),
    ...(adjustment
      ? [
          {
            label: adjustment > 0 ? "Extra charge" : "Discount by admin",
            amount: adjustment,
          },
        ]
      : []),
    ...changes.map(({ label, amount }) => ({ label, amount })),
  ];

  return {
    summary: {
      title: "Main booking",
      vehicle: getVehicleLabel(booking),
      period: {
        start: booking.BookingStartDateAndTime,
        end,
        days: countDays(booking.BookingStartDateAndTime, end),
      },
      items,
      tax,
      discount,
      total: sum(items) + tax - discount,
    },
    changeIndexes: changes.map((c) => c.index),
  };
};

const buildExtensionSummary = (booking, ext, position, { includeChanges }) => {
  const start =
    ext.BookingStartDateAndTime ??
    ext.bookingStartDateAndTime ??
    ext.originalBookingEndDateAndTime;
  const end = ext.bookingEndDateAndTime ?? ext.BookingEndDateAndTime;

  const tax = num(ext.tax) + num(ext.addonTax);
  const changes = includeChanges
    ? getBillableChanges(booking.bookingPrice)
    : [];
  const items = [
    { label: "Extension rent & add-ons", amount: num(ext.amount) },
    ...changes.map(({ label, amount }) => ({ label, amount })),
  ];

  return {
    summary: {
      title: `Extension ${position}`,
      vehicle: getVehicleLabel(booking),
      period: { start, end, days: countDays(start, end) },
      items,
      tax,
      discount: 0,
      total: sum(items) + tax,
    },
    changeIndexes: changes.map((c) => c.index),
  };
};

module.exports = { buildMainSummary, buildExtensionSummary };
