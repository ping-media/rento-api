const Booking = require("../../../db/schemas/onboarding/booking.schema.js");
const VehicleTable = require("../../../db/schemas/onboarding/vehicle-table.schema.js");
const General = require("../../../db/schemas/onboarding/general.schema.js");
const Log = require("../../../api/onboarding/models/Logs.model.js");
const station = require("../../../db/schemas/onboarding/station.schema.js");
const pickupImage = require("../../../db/schemas/onboarding/pickupImageUpload.js");
const TempExtension = require("../../../db/schemas/onboarding/tempExtension.schema.js");
const { booking } = require("./vehicles.model.js");
const { timelineFunctionServer } = require("./timeline.model.js");
const { default: axios } = require("axios");
const Timeline = require("../../../db/schemas/onboarding/timeline.schema.js");
const { createPaymentLinkUtil } = require("./razorpay.model.js");
const {
  sendPushNotificationUsingUserId,
} = require("../../../utils/pushNotification.js");
const { sendMessageAfterBooking } = require("../../../utils/index.js");
const mongoose = require("mongoose");
const crypto = require("crypto");
const User = require("../../../db/schemas/onboarding/user.schema.js");
const Razorpay = require("razorpay");
const Logs = require("../../../db/schemas/onboarding/log.js");
const { updateCouponUsage } = require("../../../helper/updateCouponCount.js");
const Station = require("../../../db/schemas/onboarding/station.schema.js");
const {
  buildExtensionConfirmedMessage,
  toWhatsappUrl,
  buildExtensionRequestMessage,
} = require("../../../utils/whatsappTemplates.js");
const {
  normalizeIndianPhone,
  escapeRegex,
} = require("../../../utils/normalizeIndianPhone.js");
const { checkStationWeeklyOff } = require("../../../utils/stationWeeklyOff.js");
const {
  validateBookingDates,
} = require("../../../utils/bookingDateValidation.js");
const { isStaff } = require("../../../utils/roles.util");
require("dotenv").config();

const razorpay = new Razorpay({
  key_id: process.env.VITE_RAZOR_KEY_ID,
  key_secret: process.env.VITE_RAZOR_KEY_SECRET,
});

function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatTime(isoString) {
  return new Date(isoString).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  });
}

const EXPORT_CHUNK_SIZE = 500;
const EXPORT_MAX_ROWS = 5000;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const getBookingExport = async (query) => {
  const obj = { status: 200, message: "Data fetched successfully", data: [] };

  try {
    const { startDate, endDate, cursor, stationId } = query;

    if (
      !DATE_ONLY_REGEX.test(startDate || "") ||
      !DATE_ONLY_REGEX.test(endDate || "") ||
      isNaN(new Date(`${startDate}T00:00:00Z`).getTime()) ||
      isNaN(new Date(`${endDate}T00:00:00Z`).getTime())
    ) {
      obj.status = 400;
      obj.message = "startDate and endDate are required (YYYY-MM-DD)";
      return obj;
    }

    if (startDate > endDate) {
      obj.status = 400;
      obj.message = "startDate cannot be after endDate";
      return obj;
    }

    if (cursor && !ObjectId.isValid(cursor)) {
      obj.status = 400;
      obj.message = "Invalid cursor";
      return obj;
    }

    // Stored dates are IST wall-clock strings with a fake "Z", so compare as strings.
    // rangeStart has no "Z" so "...T00:00:00Z" and "...T00:00:00.000Z" both sort after it;
    // rangeEnd keeps "Z" so "...T23:59:59.000Z" and "...T23:59:59Z" both sort at or before it.
    const rangeStart = `${startDate}T00:00:00`;
    const rangeEnd = `${endDate}T23:59:59Z`;

    // Overlap rule: booking starts before the range ends AND ends after the range starts
    const baseFilter = {
      BookingStartDateAndTime: { $lte: rangeEnd },
      BookingEndDateAndTime: { $gte: rangeStart },
    };
    if (stationId) baseFilter.stationId = stationId;

    // First call only: count and enforce the cap
    if (!cursor) {
      const total = await Booking.countDocuments(baseFilter);
      obj.total = total;

      if (total > EXPORT_MAX_ROWS) {
        obj.status = 400;
        obj.message = `Found ${total} bookings, the maximum per export is ${EXPORT_MAX_ROWS}. Please narrow the date range.`;
        return obj;
      }

      if (total === 0) {
        obj.message = "No records found";
        obj.pagination = {
          limit: EXPORT_CHUNK_SIZE,
          hasMore: false,
          nextCursor: null,
        };
        return obj;
      }
    }

    const pipeline = [
      {
        $match: cursor
          ? { ...baseFilter, _id: { $gt: new ObjectId(cursor) } }
          : baseFilter,
      },
      { $sort: { _id: 1 } },
      { $limit: EXPORT_CHUNK_SIZE + 1 }, // one extra row tells us if there is a next chunk
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "userId",
          pipeline: [
            {
              $project: {
                bookingId: 1,
                BookingStartDateAndTime: 1,
                BookingEndDateAndTime: 1,
                vehicleBrand: 1,
                vehicleName: 1,
                "vehicleBasic.vehicleNumber": 1,
                paymentStatus: 1,
                bookingStatus: 1,
                rideStatus: 1,
                "userId.fullName": 1,
                "userId.contact": 1,
                "userId.altContact": 1,
                "userId.email": 1,
                "bookingPrice.isDiscountZero": 1,
                "bookingPrice.discountTotalPrice": 1,
                "bookingPrice.totalPrice": 1,
                "bookingPrice.extendAmount.status": 1,
                "bookingPrice.extendAmount.amount": 1,
                "bookingPrice.extendAmount.addOnAmount": 1,
                "bookingPrice.extendAmount.tax": 1,
                "bookingPrice.extendAmount.addonTax": 1,
                "bookingPrice.extendAmount.bookingEndDateAndTime": 1,
                "bookingPrice.diffAmount.status": 1,
                "bookingPrice.diffAmount.amount": 1,
                "bookingPrice.diffAmount.refundAmount": 1,
              },
            },
          ],
        },
      },
      { $unwind: { path: "$userId", preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          "userId.fullName": {
            $concat: [
              { $ifNull: ["$userId.firstName", ""] },
              {
                $cond: {
                  if: {
                    $and: [
                      { $ne: ["$userId.firstName", null] },
                      { $ne: ["$userId.lastName", null] },
                    ],
                  },
                  then: " ",
                  else: "",
                },
              },
              { $ifNull: ["$userId.lastName", ""] },
            ],
          },
        },
      },
    ];

    const rows = await Booking.aggregate(pipeline);
    const hasMore = rows.length > EXPORT_CHUNK_SIZE;
    const data = hasMore ? rows.slice(0, EXPORT_CHUNK_SIZE) : rows;

    obj.data = data;
    obj.pagination = {
      limit: EXPORT_CHUNK_SIZE,
      hasMore,
      nextCursor: hasMore ? data[data.length - 1]._id.toString() : null,
    };
  } catch (error) {
    console.error("Error exporting bookings:", error);
    await Log({
      message: `Error exporting bookings: ${error.message}`,
      functionName: "bookingExport",
    });
    obj.status = 500;
    obj.message = "Internal server error";
  }

  return obj;
};

const getBooking = async (query) => {
  const obj = { status: 200, message: "Data fetched successfully", data: [] };

  try {
    const {
      _id,
      bookingId,
      bookingStatus,
      userId = null,
      paymentStatus,
      search,
      vehicleBrand,
      vehicleName,
      stationName,
      rideStatus,
      paymentMethod,
      payInitFrom,
      stationId,
      sortBy,
      sortOrder,
      vehicleNumber,
      fullName,
      contact,
      isCash = false,
      dateCheck,
      page = 1,
      limit = 10,
      includeCanceled = false,
    } = query;

    const normalizedContact = contact ? normalizeIndianPhone(contact) : "";

    const normalizedSearch = search ? normalizeIndianPhone(search) : "";

    if (_id) {
      if (_id.length !== 24) {
        await Log({
          message: "Invalid booking ID",
          functionName: "booking",
          userId: userId || "Admin",
        });
        obj.status = 401;
        obj.message = "Invalid booking ID";
        return obj;
      }

      const booking = await Booking.findById(_id).populate(
        "userId",
        "firstName lastName contact altContact email createdAt updatedAt",
      );

      if (!booking) {
        await Log({
          message: "Booking not found for the provided ID",
          functionName: "booking",
          userId: userId || "Admin",
        });
        obj.status = 404;
        obj.message = "Booking not found";
        return obj;
      }

      obj.data = [booking];
      return obj;
    }

    const sortby = sortBy || "createdAt";
    const sortorder = sortOrder === "asc" ? 1 : -1;

    const pipeline = [];

    const matchFilters = {};
    if (bookingId) {
      matchFilters.bookingId = {
        $regex: escapeRegex(bookingId),
        $options: "i",
      };
    }
    if (vehicleBrand) matchFilters.vehicleBrand = vehicleBrand;
    if (vehicleName) matchFilters.vehicleName = vehicleName;
    if (vehicleNumber) {
      matchFilters["vehicleBasic.vehicleNumber"] = {
        $regex: escapeRegex(vehicleNumber),
        $options: "i",
      };
    }
    if (stationName) matchFilters.stationName = stationName;
    if (bookingStatus) {
      matchFilters.bookingStatus = bookingStatus;
    } else if (
      !includeCanceled &&
      !search &&
      !bookingId &&
      !vehicleNumber &&
      !vehicleName &&
      !vehicleBrand &&
      !stationName &&
      // !stationId &&
      !userId &&
      !rideStatus &&
      !paymentStatus &&
      !paymentMethod &&
      !payInitFrom &&
      !fullName &&
      !contact
    ) {
      // Only exclude canceled when NO filters are applied at all — pure listing call
      matchFilters.bookingStatus = { $ne: "canceled" };
    }

    if (paymentStatus) matchFilters.paymentStatus = paymentStatus;
    if (userId) matchFilters.userId = userId;
    if (rideStatus) matchFilters.rideStatus = rideStatus;
    if (paymentMethod) matchFilters.paymentMethod = paymentMethod;
    if (payInitFrom) matchFilters.payInitFrom = payInitFrom;
    if (stationId) matchFilters.stationId = stationId;

    if (Object.keys(matchFilters).length > 0) {
      pipeline.push({ $match: matchFilters });
    }

    if (isCash) {
      pipeline.push({
        $match: {
          $and: [
            {
              $or: [
                {
                  "bookingPrice.AmountLeftAfterUserPaid.status": "paid",
                },
                {
                  "bookingPrice.payOnPickupMethod": {
                    $exists: true,
                  },
                },
              ],
            },
            {
              bookingStatus: { $ne: "canceled" },
            },
          ],
        },
      });
    }

    pipeline.push({
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        as: "userId",
        pipeline: [
          {
            $project: {
              firstName: 1,
              lastName: 1,
              contact: 1,
              altContact: 1,
              email: 1,
              rating: 1,
              createdAt: 1,
              updatedAt: 1,
            },
          },
        ],
      },
    });

    pipeline.push({
      $unwind: {
        path: "$userId",
        preserveNullAndEmptyArrays: true,
      },
    });

    pipeline.push({
      $addFields: {
        "userId.fullName": {
          $concat: [
            { $ifNull: ["$userId.firstName", ""] },
            {
              $cond: {
                if: {
                  $and: [
                    { $ne: ["$userId.firstName", null] },
                    { $ne: ["$userId.lastName", null] },
                  ],
                },
                then: " ",
                else: "",
              },
            },
            { $ifNull: ["$userId.lastName", ""] },
          ],
        },
      },
    });

    const populatedFilters = {};
    if (fullName) {
      populatedFilters["userId.fullName"] = {
        $regex: escapeRegex(fullName),
        $options: "i",
      };
    }
    if (normalizedContact) {
      populatedFilters["userId.contact"] = {
        $regex: normalizedContact,
        $options: "i",
      };
    }

    // Add search functionality
    if (search) {
      const searchRegex = new RegExp(escapeRegex(search), "i");

      const searchConditions = [
        { bookingId: searchRegex },
        { vehicleBrand: searchRegex },
        { vehicleName: searchRegex },
        { "vehicleBasic.vehicleNumber": searchRegex },
        { stationName: searchRegex },
        { bookingStatus: searchRegex },
        { paymentStatus: searchRegex },
        { paymentMethod: searchRegex },
        { rideStatus: searchRegex },
        { payInitFrom: searchRegex },
        { "userId.fullName": searchRegex },
        {
          "userId.contact": normalizedSearch
            ? new RegExp(normalizedSearch, "i")
            : searchRegex,
        },
        // { "userId.contact": searchRegex },
      ];

      // Handle date search based on dateCheck flag
      if (dateCheck === "pickup") {
        searchConditions.push({
          BookingStartDateAndTime: { $regex: searchRegex },
        });
      } else if (dateCheck === "dropoff") {
        searchConditions.push({
          BookingEndDateAndTime: { $regex: searchRegex },
        });
      } else {
        // If dateCheck is not present, search in both date fields (original behavior)
        searchConditions.push({
          BookingStartDateAndTime: { $regex: searchRegex },
        });
        searchConditions.push({
          BookingEndDateAndTime: { $regex: searchRegex },
        });
      }

      if (Object.keys(populatedFilters).length > 0) {
        populatedFilters.$and = [{ $or: searchConditions }, populatedFilters];
      } else {
        populatedFilters.$or = searchConditions;
      }
    }

    if (Object.keys(populatedFilters).length > 0) {
      pipeline.push({ $match: populatedFilters });
    }

    const skip = (page - 1) * limit;
    const countPipeline = [...pipeline, { $count: "total" }];

    // Ongoing rides first, only for search results and only when the frontend didn't send sortBy
    const prioritizeOngoing = !!search && !sortBy;

    if (prioritizeOngoing) {
      pipeline.push({
        $addFields: {
          _ongoingFirst: {
            $cond: [{ $eq: ["$rideStatus", "ongoing"] }, 0, 1],
          },
        },
      });
      pipeline.push({
        $sort: { _ongoingFirst: 1, [sortby]: sortorder, _id: -1 },
      });
    } else {
      pipeline.push({ $sort: { [sortby]: sortorder } });
    }

    pipeline.push({ $skip: skip });
    pipeline.push({ $limit: Number(limit) });

    if (prioritizeOngoing) {
      pipeline.push({ $project: { _ongoingFirst: 0 } });
    }

    // pipeline.push({ $sort: { [sortby]: sortorder } });
    // pipeline.push({ $skip: skip });
    // pipeline.push({ $limit: Number(limit) });

    const [bookings, countResult] = await Promise.all([
      Booking.aggregate(pipeline),
      Booking.aggregate(countPipeline),
    ]);

    if (!bookings.length) {
      await Log({
        message: "No bookings found for the provided filters",
        functionName: "booking",
        userId: userId || "Admin",
      });
      obj.message = "No records found";
      obj.status = 200;
      return obj;
    }

    obj.data = bookings;

    const totalRecords = countResult.length > 0 ? countResult[0].total : 0;
    obj.pagination = {
      totalPages: Math.ceil(totalRecords / limit),
      currentPage: Number(page),
      limit: Number(limit),
    };
  } catch (error) {
    console.error("Error fetching bookings:", error);
    await Log({
      message: `Error fetching bookings: ${error.message}`,
      functionName: "booking",
    });
    obj.status = 500;
    obj.message = "Internal server error";
  }

  return obj;
};

const getActiveBannerBooking = async (query) => {
  const obj = {
    status: 200,
    success: true,
    message: "Active booking fetched successfully",
    data: null,
  };

  try {
    const { userId } = query;

    console.log(userId);

    const now = new Date().toISOString();

    const booking = await Booking.findOne({
      userId: userId,
      bookingStatus: "done",
      rideStatus: { $in: ["pending", "ongoing"] },
      BookingEndDateAndTime: { $gt: now },
    })
      .select(
        "bookingId vehicleImage vehicleName vehicleBrand BookingStartDateAndTime BookingEndDateAndTime rideStatus stationMasterUserId",
      )
      .populate("stationMasterUserId", "contact firstName lastName")
      .sort({ BookingStartDateAndTime: 1 })
      .lean();

    if (!booking) {
      obj.success = false;
      obj.message = "No active booking found";
      return obj;
    }

    // Determine banner label based on current time vs booking window
    const rideStatusToBannerStatus = {
      pending: "upcoming",
      ongoing: "ongoing",
    };
    const bannerStatus =
      rideStatusToBannerStatus[booking.rideStatus] ?? "upcoming";

    obj.data = {
      _id: booking._id,
      bookingId: booking.bookingId,
      vehicleImage: booking.vehicleImage,
      vehicleName: booking.vehicleName,
      vehicleBrand: booking.vehicleBrand,
      BookingStartDateAndTime: booking.BookingStartDateAndTime,
      BookingEndDateAndTime: booking.BookingEndDateAndTime,
      bannerStatus: bannerStatus,
      stationManagerContact: {
        name: `${booking.stationMasterUserId?.firstName} ${booking.stationMasterUserId?.lastName}`,
        contact: booking.stationMasterUserId?.contact,
      },
    };
    return obj;
  } catch (error) {
    obj.status = 500;
    obj.success = false;
    obj.message = "Internal server error";
  }

  return obj;
};

const getVehiclesByStation = async (parms, query) => {
  const obj = {
    status: 200,
    success: true,
    message: "Vehicles fetched successfully",
    pagination: null,
    data: null,
  };

  try {
    const { stationId } = parms;

    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 10;
    const skip = (page - 1) * limit;

    // Deduplicate at DB level using aggregation, then paginate
    const [result] = await VehicleTable.aggregate([
      {
        $match: {
          stationId,
          vehicleStatus: "active",
        },
      },
      {
        $sort: { createdAt: -1 },
      },
      {
        $group: {
          _id: "$vehicleMasterId", // deduplicate by vehicleMasterId
          vehicleModel: { $first: "$vehicleModel" },
          perDayCost: { $first: "$perDayCost" },
          weekendCost: { $first: "$weekendCost" },
          freeKms: { $first: "$freeKms" },
          weekendFreeKms: { $first: "$weekendFreeKms" },
          vehiclePlan: { $first: "$vehiclePlan" },
        },
      },
      {
        $facet: {
          total: [{ $count: "count" }],
          data: [
            {
              $lookup: {
                from: "vehiclemasters",
                localField: "_id",
                foreignField: "_id",
                as: "master",
              },
            },
            { $unwind: "$master" },
            {
              $set: {
                startsWithNumber: {
                  $regexMatch: {
                    input: { $ifNull: ["$master.vehicleName", ""] },
                    regex: /^[0-9]/,
                  },
                },
                vehicleNameBase: {
                  $let: {
                    vars: {
                      match: {
                        $regexFind: {
                          input: { $ifNull: ["$master.vehicleName", ""] },
                          regex: /^(.*?)(?:\s+\d+[A-Za-z]*)?$/,
                        },
                      },
                    },
                    in: {
                      $trim: {
                        input: { $arrayElemAt: ["$$match.captures", 0] },
                      },
                    },
                  },
                },
                vehicleVersion: {
                  $let: {
                    vars: {
                      match: {
                        $regexFind: {
                          input: { $ifNull: ["$master.vehicleName", ""] },
                          regex: /(\d+)[A-Za-z]*$/,
                        },
                      },
                    },
                    in: {
                      $convert: {
                        input: { $arrayElemAt: ["$$match.captures", 0] },
                        to: "int",
                        onError: 0,
                        onNull: 0,
                      },
                    },
                  },
                },
              },
            },
            {
              $sort: {
                startsWithNumber: 1,
                vehicleNameBase: 1,
                vehicleVersion: -1,
                "master.vehicleName": 1,
              },
            },
            { $skip: skip },
            { $limit: limit },
          ],
        },
      },
    ]);

    const total = result.total[0]?.count || 0;
    const uniqueVehicles = result.data;

    const data = uniqueVehicles.map((v) => {
      const pricing = [
        {
          planName: "Per Day",
          planDuration: 1,
          planPrice: v.perDayCost,
          kmLimit: v.freeKms,
        },
        {
          planName: "Weekend",
          planDuration: 1,
          planPrice: v.weekendCost,
          kmLimit: v.weekendFreeKms ?? null,
        },
        ...[...(v.vehiclePlan || [])]
          .sort((a, b) => (a.planDuration ?? 0) - (b.planDuration ?? 0))
          .map((plan) => ({
            planId: plan.planId,
            planName: plan.planName,
            planDuration: plan.planDuration,
            planPrice: plan.planPrice,
            kmLimit: plan.kmLimit,
          })),
      ];

      return {
        vehicleMasterId: v._id,
        vehicleBrand: v.master?.vehicleBrand,
        vehicleName: v.master?.vehicleName,
        vehicleImage: v.master?.vehicleImage,
        vehicleModel: v.vehicleModel,
        pricing,
      };
    });

    obj.data = data;
    obj.pagination = {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page < Math.ceil(total / limit),
    };
    return obj;
  } catch (error) {
    console.log(error);
    obj.status = 500;
    obj.success = false;
    obj.message = "Internal server error";
  }

  return obj;
};

const getBookings = async (query) => {
  const obj = {
    status: 200,
    message: "Data fetched successfully",
    data: [],
    isEmpty: false,
  };

  try {
    const { _id, bookingId, bookingStatus, userId, paymentStatus, search } =
      query;

    if (_id) {
      const booking = await Booking.findById(_id)
        .populate(
          "userId",
          "firstName lastName contact altContact email kycApproved rating",
        )
        .populate("vehicleTableId", "vehiclePlan freeKms perDayCost")
        .populate("vehicleMasterId", "gstPercentage")
        .populate(
          "stationMasterUserId",
          "firstName lastName contact altContact email status isGstActive extraAddOn",
        );

      if (!booking) {
        await Log({
          message: "Booking not found for the provided ID",
          functionName: "booking",
          userId: userId || null,
        });
        obj.status = 404;
        obj.message = "Booking not found";
        obj.isEmpty = true;
        return obj;
      }

      const pickupImageData = await pickupImage
        .findOne({
          bookingId: booking?.bookingId,
        })
        .select("-bookingId -__v");

      const stationData = await station.findOne({
        stationId: booking?.stationId,
      });

      const pricingRules = await General.findOne({});

      if (booking && booking.vehicleTableId && pricingRules) {
        const originalPerDayCost = booking.vehicleTableId.perDayCost;
        let finalPerDayCost = originalPerDayCost;

        const startDateObj = new Date(booking.BookingStartDateAndTime);
        const endDateObj =
          booking.extendBooking?.originalEndDate ||
          booking.BookingEndDateAndTime
            ? new Date(
                booking.extendBooking?.originalEndDate ||
                  booking.BookingEndDateAndTime,
              )
            : null;

        // Check if start or end is weekend
        const startDayOfWeek = startDateObj.getDay();
        const endDayOfWeek = endDateObj?.getDay();
        const isWeekendBooking =
          startDayOfWeek === 6 ||
          startDayOfWeek === 0 ||
          endDayOfWeek === 6 ||
          endDayOfWeek === 0;

        if (isWeekendBooking && pricingRules.weakend) {
          const weekendPrice = pricingRules.weakend.Price;
          const weekendPriceType = pricingRules.weakend.PriceType;

          if (weekendPriceType === "+") {
            finalPerDayCost =
              Number(originalPerDayCost) +
              (Number(originalPerDayCost) * Number(weekendPrice)) / 100;
          } else if (weekendPriceType === "-") {
            finalPerDayCost =
              Number(originalPerDayCost) -
              (Number(originalPerDayCost) * Number(weekendPrice)) / 100;
          }
        }

        // Apply special day pricing
        if (pricingRules.specialDays && pricingRules.specialDays.length > 0) {
          pricingRules.specialDays.forEach((specialDay) => {
            const fromDate = new Date(specialDay.From);
            const toDate = new Date(specialDay.Too);

            if (
              (startDateObj >= fromDate && startDateObj <= toDate) ||
              (endDateObj >= fromDate && endDateObj <= toDate)
            ) {
              const specialPrice = specialDay.Price;
              const specialPriceType = specialDay.PriceType;

              if (specialPriceType === "+") {
                finalPerDayCost =
                  Number(originalPerDayCost) +
                  (Number(originalPerDayCost) * Number(specialPrice)) / 100;
              } else if (specialPriceType === "-") {
                finalPerDayCost =
                  Number(originalPerDayCost) -
                  (Number(originalPerDayCost) * Number(specialPrice)) / 100;
              }
            }
          });
        }
        const bookingObj = {
          ...booking.toObject(),
          stationData,
          pickupImage: pickupImageData,
        };
        bookingObj.vehicleTableId.originalPerDayCost = originalPerDayCost;
        bookingObj.vehicleTableId.perDayCost = Math.round(finalPerDayCost);
        obj.data = [bookingObj];
        return obj;
      }

      const bookingObj = {
        ...booking.toObject(),
        stationData,
        pickupImage: pickupImageData,
      };
      obj.data = [bookingObj];
      return obj;
    }

    // Build filter conditions dynamically
    const filters = {};
    if (bookingStatus) filters.bookingStatus = bookingStatus;
    if (userId) filters.userId = userId;
    if (bookingId) filters.bookingId = bookingId;
    if (paymentStatus) filters.paymentStatus = paymentStatus;

    // Add search functionality
    if (search) {
      const searchRegex = new RegExp(search, "i");
      filters.$or = [
        { bookingId: searchRegex },
        { vehicleName: searchRegex },
        { stationName: searchRegex },
        { bookingStatus: searchRegex },
        { paymentStatus: searchRegex },
      ];
    }

    // Fetch bookings
    const bookings = await Booking.find(filters)
      .populate("userId", "firstName lastName contact")
      .populate("stationMasterUserId", "firstName lastName contact")
      .sort({ createdAt: -1 });

    // console.log(filters, bookings);

    // If no bookings found
    if (!bookings || bookings.length === 0) {
      await Log({
        message: "No bookings found for the provided filters",
        functionName: "booking",
        userId: userId || null,
      });
      obj.message = "No records found";
      obj.status = 200;
      return obj;
    }

    // Add bookings to the response
    obj.data = bookings;
  } catch (error) {
    console.error("Error fetching bookings:", error);
    await Log({
      message: `Error fetching bookings: ${error.message}`,
      functionName: "booking",
      // userId: userId || null,
    });
    obj.status = 500;
    obj.message = "Internal server error";
  }

  return obj;
};

const createOrderId = async ({
  amount,
  booking_id,
  _id,
  type,
  typeId,
  customBookingId,
}) => {
  const key_id = process.env.VITE_RAZOR_KEY_ID;
  const key_secret = process.env.VITE_RAZOR_KEY_SECRET;

  // API endpoint for Razorpay order creation
  const url = "https://api.razorpay.com/v1/orders";

  // Prepare the order data to send
  const options = {
    amount: amount * 100,
    currency: "INR",
    receipt: "receipt#" + booking_id,
    payment_capture: 1,
    notes: {
      booking_id: _id.toString(),
      type: type || "",
      typeId: typeId || "",
      ...(customBookingId !== undefined && { rento_id: customBookingId }),
    },
  };

  try {
    // Make the API request to Razorpay using axios
    const response = await axios.post(url, options, {
      headers: {
        "Content-Type": "application/json",
      },
      auth: {
        username: key_id,
        password: key_secret,
      },
    });

    return response.data;
  } catch (error) {
    return error.message;
  }
};

const initiateBooking = async (req, res) => {
  const USER = req.user;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    let { bookingData, paymentMethod, isAdminBooking = false } = req.body;

    // if (isAdminBooking && !USER) {
    if (isAdminBooking && !isStaff(USER)) {
      await session.abortTransaction();
      session.endSession();
      return res.json({
        status: 401,
        message: "Authentication required for admin booking",
      });
    }

    if (!bookingData?.userId || !paymentMethod) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "Required fields missing", status: 400 });
    }

    const dateCheck = validateBookingDates(
      bookingData?.BookingStartDateAndTime,
      bookingData?.BookingEndDateAndTime,
    );

    if (!dateCheck.valid) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ status: 400, message: dateCheck.message });
    }

    // if (isAdminBooking && bookingData.vehicleTableId) {
    if (
      isAdminBooking &&
      bookingData.vehicleTableId != null &&
      bookingData?.vehicleTableId?.trim() !== ""
    ) {
      // Admin explicitly chose a vehicle — keep it and mark as assigned
      bookingData = {
        ...bookingData,
        vehicleAssigned: true,
      };
    } else {
      const { vehicleTableId: _stripped, ...restBookingData } = bookingData;

      bookingData = {
        ...restBookingData,
        vehicleAssigned: false,
        vehicleBasic: {
          ...bookingData.vehicleBasic,
          vehicleNumber: "unassigned",
        },
      };
    }

    const customerId = bookingData?.userId || null;

    if (!customerId) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "Invalid customer ID", status: 400 });
    }

    const customer = await User.findById(customerId);

    if (!customer) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "Customer not found", status: 404 });
    }

    if ((customer?.isDeleted ?? false) === true) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "User account is deleted", status: 400 });
    }

    if (customer?.status !== "active") {
      await session.abortTransaction();
      session.endSession();
      return res.json({
        message: "User account is inactive. Please contact support.",
        status: 403,
      });
    }

    // --- Idempotency guard against duplicate/retry requests ---
    // Cash bookings go straight to bookingStatus "done" with no order id,
    // so the existing dedup block below (which only checks "pending" bookings
    // with a paymentgatewayOrderId) never catches cash retries. This catches
    // any payment method, including cash.
    const DUPLICATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
    const recentDuplicateBooking = await Booking.findOne({
      userId: customerId,
      vehicleMasterId: bookingData?.vehicleMasterId,
      stationName: bookingData?.stationName,
      BookingStartDateAndTime: bookingData?.BookingStartDateAndTime,
      BookingEndDateAndTime: bookingData?.BookingEndDateAndTime,
      bookingStatus: { $ne: "canceled" },
      createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
    }).session(session);

    if (recentDuplicateBooking) {
      await session.abortTransaction();
      session.endSession();
      return res.json({
        status: 200,
        message: "Booking already created",
        data: {
          orderId: recentDuplicateBooking.paymentgatewayOrderId || "",
          booking_id: recentDuplicateBooking._id,
          bookingId: recentDuplicateBooking.bookingId,
          payableAmount:
            recentDuplicateBooking.bookingPrice?.userPaid ||
            recentDuplicateBooking.bookingPrice?.discountTotalPrice ||
            recentDuplicateBooking.bookingPrice?.totalPrice,
        },
      });
    }

    // Check for existing pending booking to avoid duplicates
    if (
      paymentMethod !== "cash" &&
      bookingData?.paymentgatewayOrderId?.toLowerCase() !== "na"
    ) {
      const existingBooking = await Booking.findOne({
        userId: customerId,
        vehicleMasterId: bookingData?.vehicleMasterId,
        stationName: bookingData?.stationName,
        BookingStartDateAndTime: bookingData?.BookingStartDateAndTime,
        BookingEndDateAndTime: bookingData?.BookingEndDateAndTime,
        $or: [
          // previously created via online/partiallyPay, still awaiting payment
          {
            bookingStatus: "pending",
            paymentStatus: "pending",
            paymentgatewayOrderId: { $exists: true, $ne: null },
          },
          // previously created via cash, ride not started yet — safe to convert
          {
            bookingStatus: "done",
            paymentMethod: "cash",
            paymentStatus: "pending",
            rideStatus: "pending",
          },
        ],
        // bookingStatus: "pending",
        // paymentStatus: "pending",
        // paymentgatewayOrderId: { $exists: true, $ne: null },
      }).session(session);

      if (existingBooking) {
        const isAmountSame =
          existingBooking.bookingPrice.totalPrice ===
            bookingData.bookingPrice.totalPrice &&
          existingBooking.bookingPrice.discountTotalPrice ===
            bookingData.bookingPrice.discountTotalPrice;

        // same payment method — reuse existing order
        if (isAmountSame && existingBooking.paymentMethod === paymentMethod) {
          // if (existingBooking.paymentMethod === paymentMethod) {
          await session.abortTransaction();
          session.endSession();
          return res.json({
            status: 200,
            message: "Existing booking found",
            data: {
              orderId: existingBooking.paymentgatewayOrderId,
              booking_id: existingBooking._id,
              bookingId: existingBooking.bookingId,
              payableAmount:
                existingBooking.bookingPrice?.userPaid ||
                existingBooking.bookingPrice?.discountTotalPrice ||
                existingBooking.bookingPrice?.totalPrice,
            },
          });
        }

        // payment method changed — recalculate and create new Razorpay order
        let updatedPrice = { ...bookingData.bookingPrice };
        // let updatedPrice = { ...existingBooking.bookingPrice };

        if (paymentMethod === "partiallyPay") {
          const station = await Station.findOne({
            stationName: bookingData?.stationName,
          })
            .select("payments")
            .session(session);

          const isPartiallyPay = station?.payments?.partiallyPay === true;
          if (!isPartiallyPay) {
            await session.abortTransaction();
            session.endSession();
            return res.json({
              message:
                "Station does not accept partial payment! Try selecting different payment mode.",
              status: 400,
            });
          }

          const partiallyPayPercentage =
            station?.payments?.partiallyPayPercentage ?? 20;
          const percentage = partiallyPayPercentage / 100;
          const totalAmount = Math.round(
            updatedPrice?.discountTotalPrice || updatedPrice?.totalPrice,
          );
          const userPaid = Math.round(totalAmount * percentage);

          updatedPrice = {
            ...updatedPrice,
            userPaid,
            AmountLeftAfterUserPaid: {
              amount: Math.round(totalAmount - userPaid),
              status: "unpaid",
            },
          };
        } else {
          // switching to online — clear partial pay fields
          updatedPrice = {
            // ...updatedPrice,
            ...bookingData.bookingPrice,
            userPaid: 0,
            AmountLeftAfterUserPaid: { amount: 0, status: "unpaid" },
          };
        }

        const payableAmount =
          paymentMethod === "partiallyPay"
            ? updatedPrice.userPaid
            : updatedPrice.discountTotalPrice &&
                updatedPrice.discountTotalPrice > 0
              ? updatedPrice.discountTotalPrice
              : updatedPrice.totalPrice;

        const razorData = await createOrderId({
          amount: payableAmount,
          booking_id: existingBooking.bookingId,
          _id: existingBooking._id,
          type: paymentMethod === "partiallyPay" ? "partiallyPay" : "",
          customBookingId: existingBooking.bookingId,
        });

        await Booking.findByIdAndUpdate(
          existingBooking._id,
          {
            $set: {
              bookingStatus: "canceled",
              paymentStatus: "failed",
              rideStatus: "canceled",
            },
          },
          { new: true },
        );

        if (razorData?.status !== "created") {
          await session.abortTransaction();
          session.endSession();
          return res.json({
            status: 500,
            message: "Failed to initiate payment",
          });
        }

        await Booking.findByIdAndUpdate(
          existingBooking._id,
          {
            $set: {
              paymentMethod,
              bookingPrice: updatedPrice,
              payInitFrom: "Razorpay",
              paymentInitiatedDate: razorData?.created_at,
              paymentgatewayOrderId: razorData?.id,
              paymentgatewayReceiptId: razorData?.receipt,
              // revert the temporary cancellation now that a fresh
              // Razorpay order was created successfully — otherwise
              // the booking stays stuck as "canceled" even after payment
              bookingStatus: "pending",
              paymentStatus: "pending",
              rideStatus: "pending",
            },
          },
          { new: true },
        );

        await session.commitTransaction();
        session.endSession();

        return res.json({
          status: 200,
          message: "Booking updated with new payment method",
          data: {
            orderId: razorData?.id,
            booking_id: existingBooking._id,
            bookingId: existingBooking.bookingId,
            payableAmount,
          },
        });
      }
    }

    // Recalculate freeLimit using per-day kmLimit from daysBreakdown
    // Frontend calculates using start-day freeKms for all days which is wrong
    // for multi-day bookings spanning weekdays and weekends
    const planKmLimit =
      bookingData.bookingPrice?.appliedPlan?.reduce(
        (sum, plan) =>
          sum + Number(plan.kmLimit || 0) * Number(plan.count || 1),
        0,
      ) || 0;

    const dayKmLimit =
      bookingData.bookingPrice?.daysBreakdown?.reduce(
        (sum, day) => sum + Number(day.kmLimit || 0),
        0,
      ) || 0;

    const correctedFreeLimit = planKmLimit + dayKmLimit;

    if (correctedFreeLimit > 0) {
      bookingData = {
        ...bookingData,
        vehicleBasic: {
          ...bookingData.vehicleBasic,
          freeLimit: correctedFreeLimit,
        },
      };
    }

    // --- Vehicle inventory/capacity check ---
    // Without this, nothing stops more bookings being created for a
    // vehicle model+station than physical units actually exist.
    const stationForCapacityCheck = await Station.findOne({
      stationName: bookingData?.stationName,
    }).session(session);

    if (!stationForCapacityCheck) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ status: 400, message: "Invalid station" });
    }

    // --- Station weekly off check ---
    const weeklyOffCheck = checkStationWeeklyOff(
      stationForCapacityCheck,
      bookingData?.BookingStartDateAndTime,
    );

    if (weeklyOffCheck.isOff) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ status: 400, message: weeklyOffCheck.message });
    }

    const totalActiveUnits = await VehicleTable.countDocuments({
      vehicleMasterId: bookingData?.vehicleMasterId,
      stationId: stationForCapacityCheck.stationId,
      vehicleStatus: "active",
    }).session(session);

    const conflictingBookingsCount = await Booking.countDocuments({
      vehicleMasterId: bookingData?.vehicleMasterId,
      stationName: bookingData?.stationName,
      bookingStatus: { $ne: "canceled" },
      rideStatus: { $ne: "completed" },
      paymentStatus: {
        $in: ["paid", "partially_paid", "partiallyPay", "pending"],
      },
      $or: [
        { rideStatus: "ongoing" },
        {
          BookingStartDateAndTime: { $lt: bookingData?.BookingEndDateAndTime },
          BookingEndDateAndTime: { $gt: bookingData?.BookingStartDateAndTime },
        },
      ],
    }).session(session);

    if (conflictingBookingsCount >= totalActiveUnits) {
      await session.abortTransaction();
      session.endSession();
      return res.json({
        status: 400,
        message:
          "No vehicles available for the selected date and time. Please choose a different slot.",
      });
    }

    // is amount goes to zero after discount
    if (bookingData?.bookingPrice?.isDiscountZero) {
      bookingData = {
        ...bookingData,
        paymentInitiatedDate: new Date().getTime(),
        paymentMethod: "online",
        bookingStatus: "done",
        paymentStatus: "paid",
      };

      const response = await booking(bookingData, { session });

      if (response?.status === 200) {
        const timeLineData = {
          userId: response?.data?.userId,
          bookingId: response?.data?.bookingId,
          currentBooking_id: response?.data?._id,
          isStart: true,
          timeLine: [
            {
              title: "Booking Created",
              date: Date.now(),
              bookingEndDateAndTime: bookingData?.BookingEndDateAndTime || "",
            },
          ],
        };
        await timelineFunctionServer(timeLineData);
      }

      //update the coupon count if discount coupon applied
      await updateCouponUsage(response?.data);
      // updateCouponUsage(bookingData);

      await session.commitTransaction();
      session.endSession();

      return res.json(response);
    }

    // for cash payment mode
    if (paymentMethod === "cash") {
      bookingData = {
        ...bookingData,
        payInitFrom: "Cash",
        bookingStatus: "done",
        paymentInitiatedDate: Date.now(),
        paymentMethod: paymentMethod,
      };

      const response = await booking(bookingData, { session });

      if (response?.status === 200) {
        const paymentAmount =
          bookingData?.bookingPrice?.discountTotalPrice > 0
            ? bookingData?.bookingPrice?.discountTotalPrice
            : bookingData?.bookingPrice?.totalPrice;

        const timeLineData_1 = {
          userId: response?.data?.userId,
          bookingId: response?.data?.bookingId,
          currentBooking_id: response?.data?._id,
          isStart: true,
          timeLine: [
            {
              title: "Booking Created",
              date: Date.now(),
              bookingEndDateAndTime: bookingData?.BookingEndDateAndTime || "",
              ...(isAdminBooking && {
                createdBy: {
                  id: USER.id,
                  firstName: USER?.firstName ?? null,
                },
              }),
            },
          ],
        };

        await timelineFunctionServer(timeLineData_1);

        const timeLineData_2 = {
          currentBooking_id: response?.data?._id,
          timeLine: [
            {
              title: "Pay Later",
              date: Date.now(),
              paymentAmount: paymentAmount || 0,
            },
          ],
        };

        await timelineFunctionServer(timeLineData_2);

        if (response?.data?.userId) {
          await sendPushNotificationUsingUserId(
            response.data.userId,
            "Ride Confirmed!",
            "Your ride is successfully booked. Get ready to pick up your vehicle on time!",
          );
        }

        if (response?.data?.bookingId) {
          const notificationSend = await sendMessageAfterBooking(
            response?.data?.bookingId,
          );

          if (!notificationSend?.success) {
            await Log({
              message: notificationSend?.message,
              functionName: "initiateBooking",
            });
          }
        }

        //update the coupon count if discount coupon applied
        await updateCouponUsage(response?.data);
        // updateCouponUsage(bookingData);

        await session.commitTransaction();
        session.endSession();

        return res.json(response);
      }
    }

    // for other payment modes
    if (paymentMethod === "partiallyPay") {
      const station = await Station.findOne({
        stationName: bookingData?.stationName,
      })
        .select("payments")
        .session(session);
      const isPartiallyPay = station?.payments?.partiallyPay === true;

      if (!isPartiallyPay) {
        await session.abortTransaction();
        session.endSession();
        return res.json({
          message:
            "station do not accept partial payment! Try selecting different payment mode.",
          status: 400,
        });
      }
      const partiallyPayPercentage =
        station?.payments?.partiallyPayPercentage ?? 20;
      const percentage = partiallyPayPercentage / 100;

      const totalAmount = Math.round(
        bookingData?.bookingPrice?.discountTotalPrice ||
          bookingData?.bookingPrice?.totalPrice,
      );

      const userPaid = Math.round(totalAmount * percentage);
      const AmountLeftAfterUserPaid = totalAmount - userPaid;

      bookingData = {
        ...bookingData,
        bookingPrice: {
          ...bookingData.bookingPrice,
          userPaid,
          AmountLeftAfterUserPaid: {
            amount: Math.round(AmountLeftAfterUserPaid),
            status: "unpaid",
          },
        },
      };
    }

    // const tempId = await generateTempId(session);
    // bookingData = {
    //   ...bookingData,
    //   paymentMethod: paymentMethod,
    //   bookingId: tempId,
    //   bookingPrice: {
    //     ...bookingData.bookingPrice,
    //     tempId,
    //     isRealAssigned: false,
    //   },
    // };
    bookingData = { ...bookingData, paymentMethod: paymentMethod };

    const response = await booking(bookingData, { session });

    if (response?.status === 200) {
      const timeLineData_1 = {
        userId: response?.data?.userId,
        bookingId: response?.data?.bookingId,
        currentBooking_id: response?.data?._id,
        isStart: true,
        timeLine: [
          {
            title: "Booking Created",
            date: Date.now(),
            bookingEndDateAndTime: bookingData?.BookingEndDateAndTime || "",
            ...(isAdminBooking && {
              createdBy: {
                id: USER.id,
                firstName: USER?.firstName ?? null,
              },
            }),
          },
        ],
      };

      await timelineFunctionServer(timeLineData_1);

      const payableAmount =
        (paymentMethod === "partiallyPay"
          ? bookingData?.bookingPrice?.userPaid
          : bookingData?.bookingPrice?.discountTotalPrice &&
              bookingData?.bookingPrice?.discountTotalPrice > 0
            ? bookingData?.bookingPrice?.discountTotalPrice
            : bookingData?.bookingPrice?.totalPrice) || 100;

      const razorData = await createOrderId({
        amount: payableAmount,
        booking_id: response?.data?.bookingId,
        _id: response?.data?._id,
        type: paymentMethod === "partiallyPay" ? "partiallyPay" : "",
        customBookingId: response?.data?.bookingId,
      });

      if (razorData?.status === "created") {
        const updateResult = await Booking.findByIdAndUpdate(
          response?.data?._id,
          {
            $set: {
              payInitFrom: "Razorpay",
              paymentInitiatedDate: razorData?.created_at,
              paymentgatewayOrderId: razorData?.id,
              paymentgatewayReceiptId: razorData?.receipt,
            },
          },
          // { session },
          { new: true },
        );

        const timeLineData = {
          currentBooking_id: response.data?._id,
          timeLine: [
            {
              title: "Payment Initiated",
              date: Date.now(),
            },
          ],
        };

        await timelineFunctionServer(timeLineData);
      } else {
        console.log(
          "[initiateBooking] razorData.status was NOT created:",
          razorData?.status,
        );
        await session.abortTransaction();
        session.endSession();
        return res.json({ status: 500, message: "Failed to initiate payment" });
      }

      await session.commitTransaction();
      session.endSession();

      return res.json({
        status: 200,
        message: response?.message,
        data: {
          orderId: razorData?.id,
          booking_id: response?.data?._id,
          bookingId: response?.data?.bookingId,
          payableAmount,
        },
      });
    }

    await session.abortTransaction();
    session.endSession();
    return res.json({
      status: 500,
      message: response?.message,
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    console.error("Booking error:", error);
    return res.json({
      status: 500,
      message: "Something went wrong",
      error: error.message,
    });
  }
};

const initiateExtensionBooking = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    let { data, extendId } = req.body;
    const amount =
      (data?.extendAmount?.amount || 0) +
      (data?.extendAmount?.tax || 0) +
      (data?.extendAmount?.addonTax || 0);

    if (!data?._id || !amount || !data?.extendAmount?.id) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "Required fields missing", status: 400 });
    }

    if (typeof amount === "number" && amount === 0) {
      await session.abortTransaction();
      session.endSession();
      return res.json({
        message: "payable amount should be greater than 0",
        status: 400,
      });
    }

    const { _id } = data;

    const booking = await Booking.findById(_id);

    if (!booking) {
      await session.abortTransaction();
      session.endSession();
      return res
        .status(200)
        .json({ status: 404, message: "Booking not found" });
    }

    if (booking.rideStatus === "completed") {
      await session.abortTransaction();
      session.endSession();
      return res
        .status(400)
        .json({ message: "Booking already marked completed!", status: 400 });
    }

    if (booking.rideStatus === "canceled") {
      await session.abortTransaction();
      session.endSession();
      return res
        .status(400)
        .json({ message: "Booking already marked canceled!", status: 400 });
    }

    const customerId = booking?.userId || null;

    if (!customerId) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "Invalid customer ID", status: 400 });
    }

    const customer = await User.findById(customerId);

    if (!customer) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "Customer not found", status: 404 });
    }

    if ((customer?.isDeleted ?? false) === true) {
      await session.abortTransaction();
      session.endSession();
      return res.json({ message: "User account is deleted", status: 400 });
    }

    if (customer?.status !== "active") {
      await session.abortTransaction();
      session.endSession();
      return res.json({
        message: "User account is inactive. Please contact support.",
        status: 403,
      });
    }

    // if (!booking) {
    //   await session.abortTransaction();
    //   session.endSession();
    //   return res
    //     .status(200)
    //     .json({ status: 404, message: "Booking not found" });
    // }

    // ─── Extend Duration Validations
    const extendDuration = data?.extendAmount?.extendDuration;

    // 1. Must be whole number
    if (!Number.isInteger(extendDuration) || extendDuration <= 0) {
      await session.abortTransaction();
      session.endSession();
      return res.status(200).json({
        status: 400,
        message:
          "Extension duration must be a whole number (e.g. 1, 2, 3) and greater than 0.",
      });
    }

    // 2. Must be at least 24 hours
    const extendStart = new Date(data?.extendAmount?.BookingStartDateAndTime);
    const extendEnd = new Date(data?.extendAmount?.bookingEndDateAndTime);

    if (isNaN(extendStart.getTime()) || isNaN(extendEnd.getTime())) {
      await session.abortTransaction();
      session.endSession();
      return res.status(200).json({
        status: 400,
        message: "Invalid extension start or end date.",
      });
    }

    const durationInHours = (extendEnd - extendStart) / (1000 * 60 * 60);

    if (durationInHours < 24) {
      await session.abortTransaction();
      session.endSession();
      return res.status(200).json({
        status: 400,
        message: "Extension duration must be at least 24 hours.",
      });
    }

    const user = await User.findById(booking.userId).session(session);
    let finalAmount = amount;

    // Recalculate freeLimit using per-day kmLimit from daysBreakdown
    const extPlanKmLimit =
      data.extendAmount?.appliedPlans?.reduce(
        (sum, plan) =>
          sum + Number(plan.kmLimit || 0) * Number(plan.count || 1),
        0,
      ) || 0;

    const extDayKmLimit =
      data.extendAmount?.daysBreakdown?.reduce(
        (sum, day) => sum + Number(day.kmLimit || 0),
        0,
      ) || 0;

    const correctedExtFreeLimit = extPlanKmLimit + extDayKmLimit;

    if (correctedExtFreeLimit > 0) {
      data = {
        ...data,
        extendAmount: {
          ...data.extendAmount,
          freeLimit: correctedExtFreeLimit,
        },
      };
    }

    // if (user) {
    //   if (user?.contact === process.env.ENVIRONMENT) {
    //     finalAmount = 1;
    //   }
    // }

    const razorData = await createOrderId({
      amount: finalAmount,
      booking_id: booking?.bookingId,
      _id: booking?._id,
      typeId: extendId,
      type: "user-extension",
      customBookingId: booking?.bookingId,
    });

    if (razorData?.status === "created") {
      // Update properties individually
      if (!booking.bookingPrice.extendAmount) {
        booking.bookingPrice.extendAmount = [];
      }

      const extendEntry = {
        ...data.extendAmount,
        paymentInitiatedDate: razorData?.created_at,
        orderId: razorData?.id || "",
      };

      // Atomic: only pushes if id doesn't already exist — prevents race condition
      const updateResult = await Booking.findOneAndUpdate(
        {
          _id: booking._id,
          "bookingPrice.extendAmount.id": { $ne: data.extendAmount.id },
        },
        {
          $push: {
            "bookingPrice.extendAmount": extendEntry,
            "bookingPrice.extendAmountBackup": extendEntry,
          },
        },
        { session, new: true },
      );

      if (!updateResult) {
        await session.abortTransaction();
        session.endSession();
        return res.json({
          status: 409,
          message: "Extension already initiated, please wait.",
        });
      }

      if (!booking.extendBooking) {
        booking.extendBooking = {};
      }

      if (!booking.extendBooking.oldBooking) {
        booking.extendBooking.oldBooking = [];
      }

      if (data.oldBookings) {
        booking.extendBooking.oldBooking.push(data.oldBookings);
      }

      booking.markModified("extendBooking");

      await booking.save({ session });

      await session.commitTransaction();
      session.endSession();

      return res.json({
        status: 200,
        success: true,
        message: "extend created successfully",
        data: {
          orderId: razorData?.id,
          type: "user-extension",
          amount: finalAmount,
        },
      });
    } else {
      await session.abortTransaction();
      session.endSession();
      return res.json({ status: 500, message: "Failed to initiate payment" });
    }
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    console.error("Booking extend error:", error);
    return res.json({
      status: 500,
      message: "Something went wrong",
      error: error.message,
    });
  }
};

const checkAndClearUnpaidExtension = async (req, res) => {
  const { booking_id } = req.body;

  try {
    const booking = await Booking.findById(booking_id);
    if (!booking)
      return res.json({ success: false, message: "Booking not found" });

    const lastExt = booking.bookingPrice?.extendAmount?.at(-1);

    if (!lastExt || lastExt.status !== "unpaid") {
      return res.json({
        success: true,
        message: "No unpaid extension found",
        canRetry: true,
      });
    }

    // No orderId — safe to delete directly
    if (!lastExt.orderId || lastExt.orderId === "") {
      booking.bookingPrice.extendAmount =
        booking.bookingPrice.extendAmount.filter((e) => e.id !== lastExt.id);
      booking.markModified("bookingPrice.extendAmount");
      await booking.save();
      return res.json({
        success: true,
        canRetry: true,
        message: "Cleared. You can retry now.",
      });
    }

    // Has orderId — check with Razorpay
    const order = await razorpay.orders.fetch(lastExt.orderId);

    if (order?.status === "paid") {
      // Recover it
      const payments = await razorpay.orders.fetchPayments(ext.orderId);
      const payment = payments?.items?.[0]; // latest payment for this order

      lastExt.status = "paid";
      lastExt.paymentMethod = "online";
      lastExt.transactionId = order.id;
      lastExt.paymentDate = new Date();

      booking.BookingEndDateAndTime =
        lastExt.bookingEndDateAndTime || lastExt.BookingEndDateAndTime;

      ext.paymentInitiatedDate = new Date().getTime();

      if (payment?.acquirer_data?.rrn) {
        ext.rrnNumber = payment.acquirer_data.rrn;
      }

      booking.bookingStatus = "extended";
      booking.markModified("bookingPrice.extendAmount");
      await booking.save();

      await timelineFunctionServer({
        currentBooking_id: booking._id,
        timeLine: [
          {
            title: "Booking Extended by User",
            date: Date.now(),
            paymentAmount: ext.amount || 0,
            endDate: ext.bookingEndDateAndTime,
            paymentId: order.id || "",
            extended: true,
          },
        ],
      });

      return res.json({
        success: true,
        canRetry: false,
        message:
          "Your previous payment was successful! Booking has been extended.",
      });
    }

    // Not paid — delete and allow retry
    booking.bookingPrice.extendAmount =
      booking.bookingPrice.extendAmount.filter((e) => e.id !== lastExt.id);
    booking.markModified("bookingPrice.extendAmount");
    await booking.save();
    return res.json({
      success: true,
      canRetry: true,
      message: "Cleared. You can retry now.",
    });
  } catch (error) {
    await Logs.create({
      message: error.message,
      functionName: "checkAndClearUnpaidExtension",
      otherInfo: { booking_id },
    });
    return res.json({
      success: false,
      message: "Unable to check status. Try again.",
    });
  }
};

const initiateExtendBooking = async (req, res) => {
  const { _id, bookingId, amount, data } = req.body;

  // Validate required fields
  if (!_id || !bookingId || !amount || !data) {
    return res.status(400).json({
      message: "Missing required fields! try again",
    });
  }

  try {
    const booking = await Booking.findById(_id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" });
    }

    const razorpayOrder = await createOrderId({
      amount: amount,
      booking_id: bookingId,
      _id: _id,
      type: "extension",
      typeId: data.extendAmount.id,
      customBookingId: booking?.bookingId,
    });

    // Update properties individually
    if (data.BookingEndDateAndTime) {
      booking.BookingEndDateAndTime = data.BookingEndDateAndTime;
    }

    if (!booking.bookingPrice.extendAmount) {
      booking.bookingPrice.extendAmount = [];
    }

    if (data.extendAmount) {
      booking.bookingPrice.extendAmount.push({
        ...data.extendAmount,
        orderId: razorpayOrder.id,
      });
    }

    if (!booking.extendBooking) {
      booking.extendBooking = {};
    }

    if (!booking.extendBooking.oldBooking) {
      booking.extendBooking.oldBooking = [];
    }

    if (data.oldBookings) {
      booking.extendBooking.oldBooking.push(data.oldBookings);
    }

    booking.bookingStatus = "extended";

    // Mark nested objects as modified
    booking.markModified("bookingPrice");
    booking.markModified("extendBooking");

    const savedBooking = await booking.save();

    if (savedBooking) {
      await timelineFunctionServer({
        currentBooking_id: booking._id,
        timeLine: [
          {
            title: "Payment Initiated",
            date: Date.now(),
            paymentAmount: amount,
            extendId: `extend_${booking.bookingId}_${data.extendAmount.id}`,
            extendDate: data.extendAmount.bookingEndDateAndTime,
          },
        ],
      });

      res.json({
        id: razorpayOrder.id,
        status: razorpayOrder.status,
        bookingUpdate: true,
      });
    } else {
      res.json({
        bookingUpdate: false,
        message: "Unable to extend booking! try again",
      });
    }
  } catch (error) {
    console.error("Error in initiateExtendBooking:", error);
    res.json({
      message: "Internal server error",
      error: error.message,
      bookingUpdate: false,
    });
  }
};

const extendBooking = async (req, res) => {
  const { _id, bookingId, amount, data, razorpay_signature } = req.body;

  // Validate required fields
  if (!_id || !bookingId || !amount || !data?.extendAmount?.id) {
    return res.status(400).json({
      message: "Missing required fields! try again",
    });
  }

  const { orderId, transactionId } = data.extendAmount;

  if (!orderId || !transactionId || !razorpay_signature) {
    return res.status(200).json({
      success: false,
      message:
        "Payment verification data missing! try contact admin for support",
    });
  }

  const body = `${orderId}|${transactionId}`;

  const expectedSignature = crypto
    .createHmac("sha256", process.env.VITE_RAZOR_KEY_SECRET)
    .update(body)
    .digest("hex");

  if (razorpay_signature !== expectedSignature) {
    return res.status(200).json({
      success: false,
      message:
        "Invalid payment signature. Payment verification failed! try contact admin for support",
    });
  }

  try {
    const booking = await Booking.findById(_id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" });
    }

    // Update properties individually
    if (!booking.bookingPrice.extendAmount) {
      booking.bookingPrice.extendAmount = [];
    }

    const existingExtension = booking.bookingPrice.extendAmount.find(
      (ext) => ext.orderId === orderId,
    );

    if (existingExtension) {
      return res.json({
        success: true,
        message: "Extension already processed",
      });
    }

    if (data.BookingEndDateAndTime) {
      booking.BookingEndDateAndTime = data.BookingEndDateAndTime;
    }

    const existingIds = booking.bookingPrice.extendAmount.map((e) => e.id);
    if (!existingIds.includes(data.extendAmount.id)) {
      booking.bookingPrice.extendAmount.push(data.extendAmount);
    }

    if (!booking.extendBooking) {
      booking.extendBooking = {};
    }

    if (!booking.extendBooking.oldBooking) {
      booking.extendBooking.oldBooking = [];
    }

    if (data.oldBookings) {
      booking.extendBooking.oldBooking.push(data.oldBookings);
    }

    booking.bookingStatus = "extended";

    // Mark nested objects as modified
    booking.markModified("bookingPrice");
    booking.markModified("extendBooking");

    const savedBooking = await booking.save();

    if (savedBooking) {
      await timelineFunctionServer({
        currentBooking_id: booking._id,
        timeLine: [
          {
            title: "Booking Extended by User",
            date: Date.now(),
            paymentAmount: amount || 0,
            endDate: data.BookingEndDateAndTime,
            paymentId: data?.extendAmount?.transactionId || "",
            extended: true,
          },
        ],
      });

      // await sendMessageAfterBooking(booking.bookingId);
      if (booking.userId) {
        sendPushNotificationUsingUserId(
          booking.userId,
          "Ride Extended!",
          "Your ride is successfully extended.",
        );
      }

      return res.json({
        success: true,
        message: "Booking extended successfully",
      });
    } else {
      return res.json({
        success: false,
        message: "Unable to extend booking! try again",
      });
    }
  } catch (error) {
    console.error("Error in extendbooking:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
      bookingUpdate: false,
    });
  }
};

const updateExtendBooking = async (req, res) => {
  const { _id, Note, data, extendId } = req.body;

  try {
    if (!_id || !extendId) {
      return res.json({
        success: false,
        status: 400,
        message: "Booking id not found!. try again",
      });
    }

    const booking = await Booking.findById(_id);

    if (!booking) {
      return res.json({
        success: false,
        status: 400,
        message: "Booking with given id not found!. try again",
      });
    }

    if (Note) {
      booking.notes = [...(booking.notes || []), Note];
      booking.markModified("notes");
    }

    const bookingPrice = booking?.bookingPrice ?? null;

    if (bookingPrice) {
      const ExtendBookings = bookingPrice?.extendAmount ?? [];
      const extendIndex = ExtendBookings.findIndex((e) => e.id === extendId);

      if (extendIndex === -1) {
        return res.json({
          success: false,
          status: 400,
          message: "Extend booking not found!",
        });
      }

      ExtendBookings[extendIndex] = {
        ...ExtendBookings[extendIndex],
        ...data,
      };
      booking.BookingEndDateAndTime =
        ExtendBookings[extendIndex]?.bookingEndDateAndTime ||
        ExtendBookings[extendIndex]?.BookingEndDateAndTime;
      booking.bookingStatus = "extended";

      booking.markModified("bookingPrice.extendAmount");
    } else {
      return res.json({
        success: false,
        status: 400,
        message: "Not able to get booking data! try again",
      });
    }

    await booking.save();

    return res.json({
      success: true,
      status: 200,
      message: "extension update successfully.",
    });
  } catch (error) {
    return res.json({
      success: false,
      status: 500,
      message: "Not able to update the extension data!. try again",
    });
  }
};

const initiateExtendBookingAfterPayment = async (req, res) => {
  const { userType, id: USERID, firstName } = req.user;
  let {
    _id,
    bookingId,
    amount,
    data,
    extensionMode,
    extensionNote,
    isUser = false,
    createPaymentLink = true,
  } = req.body;

  if (!_id || !bookingId || !amount || !data || !extensionMode) {
    return res.status(400).json({ message: "Missing required fields" });
  }

  const allowedModes = ["online", "cash"];
  if (!allowedModes.includes(extensionMode?.toLowerCase())) {
    return res
      .status(400)
      .json({ message: "Invalid extension mode. Allowed: online, cash." });
  }

  try {
    const booking = await Booking.findById(_id).populate(
      "userId",
      "contact firstName lastName status isDeleted",
    );

    if (!booking) {
      return res.status(200).json({ message: "Booking not found" });
    }

    const customer = booking.userId;

    if (!customer) {
      return res
        .status(200)
        .json({ success: false, message: "Customer not found" });
    }

    if ((customer?.isDeleted ?? false) === true) {
      return res
        .status(200)
        .json({ success: false, message: "User account is deleted" });
    }

    if (customer?.status !== "active") {
      return res.status(200).json({
        success: false,
        message: "User account is inactive. Please contact support.",
      });
    }

    const allowedPaymentStatuses = ["paid", "partiallyPay", "partially_paid"];
    if (!allowedPaymentStatuses.includes(booking.paymentStatus)) {
      return res.status(200).json({
        success: false,
        message:
          "Please complete the initial payment and start the ride before extending.",
      });
    }

    const extendId = `${booking.bookingId}_ext_${data.extendAmount.id}` || "";

    if (extendId.trim() === "") {
      return res
        .status(200)
        .json({ message: "Unable to create extend id! try again" });
    }

    if (extensionMode === "cash") {
      data = {
        ...data,
        extendAmount: {
          ...data?.extendAmount,
          extendId,
          paymentInitiatedDate: new Date().getTime(),
          paymentSuccessDate: new Date().getTime(),
          paymentMethod: "cash",
          status: "paid",
        },
      };

      if (data.BookingEndDateAndTime) {
        booking.BookingEndDateAndTime = data.BookingEndDateAndTime;
      }

      if (!Array.isArray(booking.bookingPrice.extendAmount)) {
        booking.bookingPrice.extendAmount = [];
      }

      const existingIds = booking.bookingPrice.extendAmount.map((e) => e.id);
      if (!existingIds.includes(data.extendAmount.id)) {
        booking.bookingPrice.extendAmount.push(data.extendAmount);
      }

      if (!booking.extendBooking) {
        booking.extendBooking = {};
      }

      if (!booking.extendBooking.oldBooking) {
        booking.extendBooking.oldBooking = [];
      }

      if (data.oldBookings) {
        booking.extendBooking.oldBooking.push(data.oldBookings);
      }

      // if (extensionNote !== null) {
      //   booking.notes.push(extensionNote);
      // }

      booking.bookingStatus = "extended";

      // Mark nested objects as modified
      booking.markModified("bookingPrice");
      booking.markModified("extendBooking");

      const savedBooking = await booking.save();

      if (savedBooking) {
        await timelineFunctionServer({
          currentBooking_id: booking._id,
          timeLine: [
            {
              title: isUser
                ? "Booking Extended by User"
                : `Booking Extended by ${userType === "admin" ? "Admin" : "Manager"}`,
              date: Date.now(),
              ...(extensionNote && { notes: [extensionNote] }),
              paymentAmount: amount || 0,
              endDate: data.BookingEndDateAndTime,
              extended: true,
              ...(USERID && {
                createdBy: {
                  id: USERID,
                  firstName: firstName,
                },
              }),
            },
          ],
        });

        if (booking.userId) {
          sendPushNotificationUsingUserId(
            booking.userId,
            "Ride Extended!",
            "Your ride is successfully extended.",
          );
        }

        // building the whatsapp message link
        let whatsappUrl;
        try {
          const station = await Station.findOne({
            stationId: booking.stationId,
          }).select("mapLink");

          const stationMaster = await User.findById(
            booking.stationMasterUserId,
          ).select("contact");

          const confirmedMessage = buildExtensionConfirmedMessage({
            customerName: `${booking.userId.firstName} ${booking.userId.lastName}`,
            bookingId: booking.bookingId,
            vehicleName: `${booking.vehicleBrand} ${booking.vehicleName}`,
            vehicleNo: booking.vehicleBasic.vehicleNumber,
            stationLocation: station?.mapLink,
            newDropDate: formatDate(data.extendAmount.BookingEndDateAndTime),
            newDropTime: formatTime(data.extendAmount.BookingEndDateAndTime),
            amountPaid: amount,
            supportContact: stationMaster?.contact,
          });

          whatsappUrl = toWhatsappUrl(
            `+91${booking.userId.contact}`,
            confirmedMessage,
          );
        } catch (whatsappError) {
          console.error(
            "WhatsApp link generation failed:",
            whatsappError.message,
          );
        }

        return res.json({
          success: true,
          message: "Ride extended successfully",
          whatsappUrl,
          timeLine: {
            currentBooking_id: booking._id,
            timeLine: [
              {
                title: isUser
                  ? "Booking Extended by User"
                  : `Booking Extended by ${userType === "admin" ? "Admin" : "Manager"}`,
                date: Date.now(),
                ...(extensionNote && { notes: [extensionNote] }),
                paymentAmount: amount || 0,
                endDate: data.BookingEndDateAndTime,
                extended: true,
                ...(USERID && {
                  createdBy: {
                    id: USERID,
                    firstName: firstName,
                  },
                }),
              },
            ],
          },
        });
      } else {
        return res.json({
          success: false,
          message: "unable to extend booking! try again",
        });
      }
    }

    const razorpayOrder = await createOrderId({
      amount: amount,
      booking_id: booking.bookingId,
      _id: _id,
      type: "extension",
      typeId: extendId,
      requestFrom: isUser ? "user" : "admin",
      customBookingId: booking?.bookingId,
    });

    await TempExtension.create({
      extendId: extendId,
      bookingId: booking._id || _id,
      userId: booking.userId,
      razorpayOrderId: razorpayOrder.id,
      amount,
      extendData: {
        ...data,
        extendAmount: {
          ...data?.extendAmount,
          extendId,
          orderId: razorpayOrder.id,
        },
      },
      isCompleted: false,
    });

    if (isUser) {
      if (razorpayOrder?.id) {
        return res.status(200).json({
          success: true,
          message: "extend request placed",
          orderId: razorpayOrder.id,
          booking_id: booking._id || _id,
          payableAmount: amount,
        });
      } else {
        return res.status(200).json({
          success: false,
          message: "unable to complete extend request! try again",
        });
      }
    }

    const paymentLink = await createPaymentLinkUtil({
      bookingId: _id,
      amount,
      orderId: razorpayOrder.id,
      type: "extension",
      typeId: extendId,
      endDate: data.extendAmount.bookingEndDateAndTime,
      requestFrom: "admin",
      extensionNote,
    });

    if (paymentLink?.paymentLinkId) {
      let whatsappUrl;
      try {
        const stationMaster = await User.findById(
          booking.stationMasterUserId,
        ).select("contact");

        const requestMessage = buildExtensionRequestMessage({
          customerName: `${booking.userId.firstName} ${booking.userId.lastName}`,
          bookingId: booking.bookingId,
          vehicleName: `${booking.vehicleBrand} ${booking.vehicleName}`,
          vehicleNo: booking.vehicleBasic.vehicleNumber,
          extensionDuration: data.extendAmount.extendDuration,
          payableAmount: amount,
          paymentLink: paymentLink.paymentLink,
          supportContact: stationMaster?.contact,
        });

        whatsappUrl = toWhatsappUrl(
          `+91${booking.userId.contact}`,
          requestMessage,
        );
      } catch (error) {
        console.error("WhatsApp link generation failed:", error.message);
      }

      res.status(200).json({
        success: true,
        message: "extend request placed",
        whatsappUrl,
        timeLine: paymentLink?.timeLineData || null,
      });
    } else {
      res.status(200).json({
        success: false,
        message: "unable to complete extend request! try again",
      });
    }
  } catch (error) {
    console.error("initiateExtendBooking error:", error);
    res
      .status(500)
      .json({ message: "Internal Server Error", error: error.message });
  }
};

const updateBooking = async (req, res) => {
  const { BookingStartDateAndTime, BookingEndDateAndTime, _id } = req.body;

  if (!_id || !BookingStartDateAndTime || !BookingEndDateAndTime) {
    return res.status(200).json({
      message: "Missing required fields! try again",
    });
  }

  try {
    const booking = await Booking.findById(_id);
    if (!booking) {
      return res.status(200).json({ message: "Booking not found" });
    }

    const oldStart = booking.BookingStartDateAndTime;
    const oldEnd = booking.BookingEndDateAndTime;
    const newStart = BookingStartDateAndTime;
    const newEnd = BookingEndDateAndTime;

    const isStartUpdate = newStart !== oldStart;
    const isEndUpdate = newEnd !== oldEnd;

    const shouldCheckConflicts =
      (isStartUpdate && newStart < oldStart) ||
      (isEndUpdate && newEnd > oldEnd);

    if (shouldCheckConflicts) {
      const conflict = await Booking.findOne({
        vehicleTableId: booking.vehicleTableId,
        _id: { $ne: booking._id },
        $or: [
          {
            BookingStartDateAndTime: { $lt: newEnd },
            BookingEndDateAndTime: { $gt: newStart },
          },
        ],
      });

      if (conflict) {
        return res.status(200).json({
          success: false,
          message: `The vehicle is already booked during the selected time with booking id ${
            conflict?.bookingId || "--"
          }.`,
        });
      }
    }

    // Perform update
    booking.BookingStartDateAndTime = newStart;
    booking.BookingEndDateAndTime = newEnd;
    await booking.save();

    const timelineData = {
      currentBooking_id: booking._id,
      timeLine: [
        {
          title: "Booking Rescheduled By Admin",
          date: Date.now(),
          newStartDate: isStartUpdate ? newStart : "",
          newEndDate: isEndUpdate ? newEnd : "",
        },
      ],
    };

    await timelineFunctionServer(timelineData);

    res.json({
      success: true,
      isStartUpdate,
      isEndUpdate,
      timeline: timelineData.timeLine[0],
    });
  } catch (error) {
    console.warn(
      "Unable to update or rescheduled booking! try again",
      error?.message,
    );
    res.json({
      success: false,
      message: "Unable to update or rescheduled booking! try again.",
    });
  }
};

const rescheduleBooking = async (req, res) => {
  const USER = req.user;
  const { BookingStartDateAndTime, BookingEndDateAndTime, _id } = req.body;

  if (!_id || !BookingStartDateAndTime || !BookingEndDateAndTime) {
    return res.status(200).json({
      success: false,
      message: "Missing required fields! try again",
    });
  }

  try {
    const booking = await Booking.findById(_id);

    if (!booking) {
      return res.status(200).json({
        success: false,
        message: "Booking not found",
      });
    }

    const oldStart = booking.BookingStartDateAndTime;
    const oldEnd = booking.BookingEndDateAndTime;

    const newStart = BookingStartDateAndTime;
    const newEnd = BookingEndDateAndTime;

    const isStartUpdate = oldStart !== newStart;
    const isEndUpdate = oldEnd !== newEnd;

    if (!isStartUpdate && !isEndUpdate) {
      return res.status(200).json({
        success: false,
        message: "Booking dates are already the same.",
      });
    }

    booking.BookingStartDateAndTime = newStart;
    booking.BookingEndDateAndTime = newEnd;

    await booking.save();

    const timelineData = {
      currentBooking_id: booking._id,
      timeLine: [
        {
          title: "Booking Rescheduled",
          date: Date.now(),

          oldDates: {
            start: isStartUpdate ? oldStart : null,
            end: isEndUpdate ? oldEnd : null,
          },

          newDates: {
            start: isStartUpdate ? newStart : null,
            end: isEndUpdate ? newEnd : null,
          },
          ...(USER && {
            createdBy: {
              id: USER.id,
              firstName: USER.firstName,
            },
          }),
        },
      ],
    };

    await timelineFunctionServer(timelineData);

    return res.status(200).json({
      success: true,
      message: "Booking rescheduled successfully",
      timeline: timelineData.timeLine[0],
    });
  } catch (error) {
    console.warn("Unable to reschedule booking! try again", error?.message);

    return res.status(200).json({
      success: false,
      message: "Unable to reschedule booking! try again.",
    });
  }
};

const editBooking = async (req, res) => {
  const { addOn, totalAddOnPrice, addonTax, _id } = req.body;

  if (!_id || !addOn) {
    return res.status(200).json({
      message: "Missing required fields! try again",
    });
  }

  try {
    const booking = await Booking.findById(_id);
    if (!booking) {
      return res.status(200).json({ message: "Booking not found" });
    }

    const bookingPrice = booking.bookingPrice;
    addOn.forEach((item) => {
      const exists = bookingPrice.extraAddonDetails.some(
        (existing) => existing._id === item._id,
      );

      if (!exists) {
        bookingPrice.extraAddonDetails.push(item);
      }
    });

    bookingPrice.extraAddonPrice += totalAddOnPrice;
    bookingPrice.addonTax += Number(addonTax) || 0;

    let amount = 0;
    if (!bookingPrice?.isDiscountZero && bookingPrice.discountTotalPrice > 0) {
      bookingPrice.discountTotalPrice += totalAddOnPrice;
      amount = bookingPrice.discountTotalPrice;
    } else {
      bookingPrice.totalPrice += totalAddOnPrice;
      amount = bookingPrice?.totalPrice;
    }

    booking.markModified("bookingPrice");
    await booking.save();

    const timeLineData = {
      currentBooking_id: booking._id,
      timeLine: [
        {
          title: "Booking Updated",
          paymentAmount: amount,
          date: Date.now(),
        },
      ],
    };

    await timelineFunctionServer(timeLineData);

    res.json({
      success: true,
      message: "Booking updated successfully",
      data: bookingPrice,
      timeLineData,
    });
  } catch (error) {
    console.warn("Unable to update booking! try again", error?.message);
    res.json({
      success: false,
      message: "Unable to update booking! try again.",
    });
  }
};

const removeExtendByExtendId = async (extendId) => {
  try {
    const doc = await Timeline.findOne({ "timeLine.extendId": extendId });

    if (!doc) {
      console.log("No timeline entry found with extendId:", extendId);
      return { success: false, message: "No matching document" };
    }

    const result = await Timeline.updateOne(
      { "timeLine.extendId": extendId },
      { $pull: { timeLine: { extendId: extendId } } },
    );

    if (result.modifiedCount > 0) {
      console.log("Successfully removed extend entry from timeLine");
      return { success: true };
    } else {
      console.log("Extend ID found, but entry was not removed");
      return { success: false };
    }
  } catch (error) {
    console.error("Error removing extend entry:", error);
    return { success: false, error };
  }
};

const deleteBooking = async (req, res) => {
  const { bookingId, userId, type, typeId } = req.body;

  if (!bookingId && !userId) {
    return res.status(400).json({ message: "Booking ID is required" });
  }

  try {
    if (type === "extend" && typeId && Number(typeId) != 0) {
      const booking = await Booking.findById(bookingId);

      if (!booking) {
        return res
          .status(404)
          .json({ success: false, message: "Booking not found" });
      }

      const extendArray = booking.bookingPrice.extendAmount || [];

      const index = extendArray.findIndex((item) => item.id === Number(typeId));

      if (index === -1) {
        return res
          .status(404)
          .json({ success: false, message: "Extend item not found" });
      }

      const { extendId, originalBookingEndDateAndTime } = extendArray[index];
      extendArray.splice(index, 1);

      if (originalBookingEndDateAndTime) {
        booking.BookingEndDateAndTime = originalBookingEndDateAndTime;
      }

      if (
        !booking.bookingPrice.extendAmount ||
        booking.bookingPrice.extendAmount?.length === 0
      ) {
        booking.bookingStatus = "done";
      }

      booking.markModified("bookingPrice");

      // Save updated booking
      await booking.save();

      if (extendId) {
        await removeExtendByExtendId(extendId);
      }

      return res.status(200).json({
        message: "Extend entry and related timeline deleted",
        success: true,
      });
    }

    const deletedBooking = await Booking.findByIdAndDelete(bookingId);

    if (!deletedBooking) {
      return res.status(404).json({ message: "Booking not found" });
    }
    if (bookingId) {
      await Timeline.deleteMany({ currentBooking_id: bookingId });
    }

    res.status(200).json({
      message: "Booking and timeline deleted successfully",
      success: true,
    });
  } catch (error) {
    console.error("Error deleting booking:", error);
    res.status(500).json({ message: "Server error while deleting booking" });
  }
};

module.exports = {
  getBookings,
  getBooking,
  initiateBooking,
  initiateExtensionBooking,
  checkAndClearUnpaidExtension,
  createOrderId,
  extendBooking,
  initiateExtendBooking,
  initiateExtendBookingAfterPayment,
  editBooking,
  updateBooking,
  updateExtendBooking,
  rescheduleBooking,
  getActiveBannerBooking,
  getVehiclesByStation,
  deleteBooking,
  getBookingExport,
};
