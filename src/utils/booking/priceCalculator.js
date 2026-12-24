// Only place where booking money is calculated. Pure functions, no DB.
const num = (v) => Number(v) || 0;
const percentOf = (amount, percent) =>
  Math.round((amount * num(percent)) / 100);

const DAY_MS = 24 * 60 * 60 * 1000;
const getBookingDays = (start, end) =>
  Math.max(1, Math.ceil((new Date(end) - new Date(start)) / DAY_MS));

// const calculateAddOns = (addOns, days, isGstActive) =>
//   addOns.reduce(
//     (acc, item) => {
//       const raw = num(item.amount) * days;
//       const price = Math.round(
//         num(item.maxAmount) > 0 ? Math.min(raw, num(item.maxAmount)) : raw,
//       );
//       // station GST and add-on GST must both be on
//       const isTaxed = isGstActive && item.gstStatus === "active";

//       return {
//         price: acc.price + price,
//         tax: acc.tax + (isTaxed ? percentOf(price, item.gstPercentage) : 0),
//       };
//     },
//     { price: 0, tax: 0 },
//   );

const calculateAddOns = (addOns, days, isGstActive) => {
  const lines = addOns.map((item) => {
    const raw = num(item.amount) * days;
    const price = Math.round(
      num(item.maxAmount) > 0 ? Math.min(raw, num(item.maxAmount)) : raw,
    );
    // station GST and add-on GST must both be on
    const percentage =
      isGstActive && item.gstStatus === "active" ? num(item.gstPercentage) : 0;

    return {
      name: item.name,
      price,
      percentage,
      tax: percentOf(price, percentage),
    };
  });

  return {
    price: lines.reduce((sum, line) => sum + line.price, 0),
    tax: lines.reduce((sum, line) => sum + line.tax, 0),
    lines,
  };
};

// rent - coupon + add-ons = taxable, GST goes on top
const calculatePrice = ({
  rent,
  days,
  addOns = [],
  discount = 0,
  isGstActive,
  gstPercentage,
}) => {
  const rentAmount = Math.round(num(rent));
  const discountPrice = Math.min(Math.round(num(discount)), rentAmount);
  const addOn = calculateAddOns(addOns, days, isGstActive);
  const tax = isGstActive
    ? percentOf(rentAmount - discountPrice, gstPercentage)
    : 0;

  // readers expect: totalPrice - discountPrice = payable
  const totalPrice = rentAmount + addOn.price + tax + addOn.tax;
  const payableAmount = totalPrice - discountPrice;

  return {
    bookingPrice: rentAmount,
    vehiclePrice: rentAmount,
    extraAddonPrice: addOn.price,
    tax,
    addonTax: addOn.tax,
    discountPrice,
    totalPrice,
    discountTotalPrice: discountPrice > 0 ? payableAmount : 0,
    isDiscountZero: payableAmount === 0,
    payableAmount,
  };
};

const splitPayment = (payableAmount, paymentMethod, percent = 20) => {
  const userPaid =
    paymentMethod === "partiallyPay" ? percentOf(payableAmount, percent) : 0;

  return {
    userPaid,
    AmountLeftAfterUserPaid: {
      amount: userPaid > 0 ? payableAmount - userPaid : 0,
      status: "unpaid",
    },
  };
};

module.exports = {
  getBookingDays,
  calculateAddOns,
  calculatePrice,
  splitPayment,
};
