const Booking = require("../../../db/schemas/onboarding/booking.schema");
const User = require("../../../db/schemas/onboarding/user.schema");
const InvoiceTbl = require("../../../db/schemas/onboarding/invoice-tbl.schema");
const {
  buildMainSummary,
  buildExtensionSummary,
} = require("../../../utils/invoice/invoiceSummary");

const BOOKING_FIELDS =
  "userId bookingId paymentStatus bookingStatus bookingPrice vehicleBasic vehicleName BookingStartDateAndTime BookingEndDateAndTime";
const PAID_STATUSES = [
  "pending",
  "partiallyPay",
  "partially_paid",
  "paid",
  "failed",
  "refunded",
];

const isMain = (invoice) => invoice.partType !== "extension";
const getExtId = (ext, index) => ext?.id ?? index + 1;

const nextMainNumber = async () => {
  const year = new Date().getFullYear();
  const last = await InvoiceTbl.findOne({ partType: { $ne: "extension" } })
    .sort({ createdAt: -1 })
    .select("invoiceNumber")
    .lean();
  const match = last?.invoiceNumber?.match(
    new RegExp(`^INV-${year}-(\\d{5})$`),
  );
  const sequence = (match ? Number(match[1]) : 0) + 1;
  return `INV-${year}-${String(sequence).padStart(5, "0")}`;
};

const getInvoiceParts = async (currentBookingId) => {
  try {
    const booking = await Booking.findById(currentBookingId)
      .select(BOOKING_FIELDS)
      .lean();
    if (!booking) return { status: 404, message: "Booking not found" };

    const invoices = await InvoiceTbl.find({ bookingId: booking.bookingId })
      .select("invoiceNumber partType extensionId summary.total")
      .lean();

    const mainInvoice = invoices.find(isMain);
    const extensions = booking.bookingPrice?.extendAmount || [];
    const invoiceOf = (ext, i) =>
      invoices.find(
        (inv) => !isMain(inv) && inv.extensionId === getExtId(ext, i),
      );
    const firstOpen = extensions.findIndex((e, i) => !invoiceOf(e, i));

    const toInvoice = (inv) =>
      inv ? { _id: inv._id, invoiceNumber: inv.invoiceNumber } : null;

    const mainPreview = buildMainSummary(booking, {
      includeChanges: !mainInvoice,
    }).summary;
    const mainBlocked =
      booking.bookingStatus === "canceled"
        ? "Booking is canceled"
        : booking.paymentStatus === "pending"
          ? "Payment is pending"
          : "";

    const parts = [
      {
        key: "main",
        partType: "main",
        title: "Main booking",
        period: mainPreview.period,
        amount: mainInvoice?.summary?.total ?? mainPreview.total,
        invoice: toInvoice(mainInvoice),
        canCreate: !mainInvoice && !mainBlocked,
        reason: mainInvoice ? "" : mainBlocked,
      },
      ...extensions.map((ext, i) => {
        const invoice = invoiceOf(ext, i);
        const preview = buildExtensionSummary(booking, ext, i + 1, {
          includeChanges: Boolean(mainInvoice) && i === firstOpen,
        }).summary;
        const reason = invoice
          ? ""
          : ext.status !== "paid"
            ? "Extension payment is pending"
            : !mainInvoice
              ? "Create main invoice first"
              : "";
        return {
          key: `extension-${getExtId(ext, i)}`,
          partType: "extension",
          extensionId: getExtId(ext, i),
          title: `Extension ${i + 1}`,
          period: preview.period,
          amount: invoice?.summary?.total ?? preview.total,
          invoice: toInvoice(invoice),
          canCreate: !invoice && !reason,
          reason,
        };
      }),
    ];

    return { status: 200, message: "Invoice parts retrieved", data: parts };
  } catch (error) {
    console.error("getInvoiceParts:", error.message);
    return { status: 500, message: `Server error: ${error.message}` };
  }
};

const createInvoicePart = async ({
  currentBookingId,
  partType = "main",
  extensionId,
}) => {
  try {
    if (!["main", "extension"].includes(partType))
      return { status: 401, message: "Invalid invoice part" };

    const booking = await Booking.findById(currentBookingId)
      .select(BOOKING_FIELDS)
      .lean();
    if (!booking) return { status: 401, message: "Booking not found" };

    const user = await User.findById(booking.userId)
      .select("firstName lastName contact email")
      .lean();
    if (!user) return { status: 401, message: "userData not found" };

    if (!PAID_STATUSES.includes(booking.paymentStatus))
      return { status: 401, message: "Invalid paidInvoice value" };

    const invoices = await InvoiceTbl.find({ bookingId: booking.bookingId })
      .select("invoiceNumber partType extensionId")
      .lean();
    const mainInvoice = invoices.find(isMain);
    const setOps = {};
    let built;
    let invoiceNumber;
    let savedExtensionId;

    if (partType === "main") {
      if (mainInvoice)
        return {
          status: 401,
          message: "Invoice already exists for this booking",
        };
      if (
        booking.bookingStatus === "canceled" ||
        booking.paymentStatus === "pending"
      )
        return { status: 401, message: "Booking is not ready for invoice" };

      built = buildMainSummary(booking, { includeChanges: true });
      invoiceNumber = await nextMainNumber();
      setOps["bookingPrice.isInvoiceCreated"] = true;
    } else {
      if (!mainInvoice)
        return { status: 401, message: "Create the main invoice first" };

      const extensions = booking.bookingPrice?.extendAmount || [];
      const index = extensions.findIndex(
        (e, i) => String(getExtId(e, i)) === String(extensionId),
      );
      if (index === -1) return { status: 401, message: "Extension not found" };
      if (extensions[index].status !== "paid")
        return { status: 401, message: "Extension payment is pending" };

      savedExtensionId = getExtId(extensions[index], index);
      if (
        invoices.some((i) => !isMain(i) && i.extensionId === savedExtensionId)
      )
        return {
          status: 401,
          message: "Invoice already exists for this extension",
        };

      built = buildExtensionSummary(booking, extensions[index], index + 1, {
        includeChanges: true,
      });
      invoiceNumber = `${mainInvoice.invoiceNumber}-E${index + 1}`;
      setOps[`bookingPrice.extendAmount.${index}.isInvoiceCreated`] = true;
      setOps[`bookingPrice.extendAmount.${index}.invoiceNumber`] =
        invoiceNumber;
    }

    built.changeIndexes.forEach((i) => {
      setOps[`bookingPrice.diffAmount.${i}.invoiceNumber`] = invoiceNumber;
    });

    const invoiceData = {
      userId: booking.userId,
      bookingId: booking.bookingId,
      bookingPrice: booking.bookingPrice,
      paidInvoice: booking.paymentStatus,
      invoiceNumber,
      vehicleBasic: booking.vehicleBasic,
      vehicleName: booking.vehicleName,
      firstName: user.firstName,
      lastName: user.lastName,
      contact: user.contact,
      email: user.email,
      partType,
      ...(savedExtensionId !== undefined && { extensionId: savedExtensionId }),
      summary: built.summary,
    };

    await new InvoiceTbl(invoiceData).save();
    await Booking.updateOne({ _id: currentBookingId }, { $set: setOps });

    return {
      status: 200,
      message: "New invoice created successfully",
      data: invoiceData,
    };
  } catch (error) {
    console.error("Error in createInvoicePart:", error.message);
    return { status: 500, message: `Server error: ${error.message}` };
  }
};

const deleteInvoicePart = async ({ _id }) => {
  try {
    const invoice = await InvoiceTbl.findById(_id).lean();
    if (!invoice) return { status: 404, message: "Invoice not found." };

    if (isMain(invoice)) {
      const hasExtension = await InvoiceTbl.exists({
        bookingId: invoice.bookingId,
        partType: "extension",
      });
      if (hasExtension)
        return { status: 400, message: "Delete the extension invoices first." };
    }

    await InvoiceTbl.deleteOne({ _id });

    const booking = await Booking.findOne({ bookingId: invoice.bookingId })
      .select("bookingPrice.diffAmount bookingPrice.extendAmount")
      .lean();
    if (!booking)
      return { status: 200, message: "Invoice deleted successfully" };

    const $set = {};
    const $unset = {};

    if (isMain(invoice)) {
      $set["bookingPrice.isInvoiceCreated"] = false;
    } else {
      (booking.bookingPrice?.extendAmount || []).forEach((ext, i) => {
        if (ext?.invoiceNumber !== invoice.invoiceNumber) return;
        $unset[`bookingPrice.extendAmount.${i}.isInvoiceCreated`] = "";
        $unset[`bookingPrice.extendAmount.${i}.invoiceNumber`] = "";
      });
    }
    // changes billed on this invoice go back to the next one
    (booking.bookingPrice?.diffAmount || []).forEach((d, i) => {
      if (d?.invoiceNumber === invoice.invoiceNumber)
        $unset[`bookingPrice.diffAmount.${i}.invoiceNumber`] = "";
    });

    const update = {
      ...(Object.keys($set).length && { $set }),
      ...(Object.keys($unset).length && { $unset }),
    };
    if (Object.keys(update).length)
      await Booking.updateOne({ bookingId: invoice.bookingId }, update);

    return {
      status: 200,
      message: "Invoice deleted and booking updated successfully",
    };
  } catch (error) {
    console.error("Error in deleteInvoicePart:", error.message);
    return { status: 500, message: `Server error: ${error.message}` };
  }
};

module.exports = { getInvoiceParts, createInvoicePart, deleteInvoicePart };
