const router = require("express").Router();
const vehiclesService = require("../services/vehicles.service");
const auth = require("../../../middlewares/auth/index");
const User = require("../../../db/schemas/onboarding/user.schema");
const multer = require("multer");
const storage = multer.memoryStorage();
const upload1 = multer({ storage: storage });
require("dotenv").config();
const axios = require("axios");
const mongoose = require("mongoose");
const ObjectId = mongoose.Types.ObjectId;
const {
  fileUpload,
  updateLocation,
} = require("../models/locationUpload.model");
const {
  VehicalfileUpload,
  enableOrDisableVehicles,
} = require("../models/createVehicleMasterUpload");
const Location = require("../../../db/schemas/onboarding/location.schema");
const vehicleMaster = require("../../../db/schemas/onboarding/vehicle-master.schema");
const {
  getAllVehiclesData,
  updateMultipleVehicles,
  getVehicleIds,
  getAvailableVehicleIds,
  getVehicleExport,
} = require("../models/getAllVehicleDataAdmin");
const { documentUpload, getDocument } = require("../models/DocumentUpload");
const { getAllDocument } = require("../models/getAllDocumentAdmin");
const { emailOtp, verify } = require("../models/otpSendByEmail");
const {
  getPickupImage,
  pickupImageUp,
  getAllPickupImage,
  savePickupImageLinks,
} = require("../models/pickupImageUpload");
const { getAllLogs } = require("../models/getlogs.model");
const Log = require("../models/Logs.model");
const Document = require("../../../db/schemas/onboarding/DocumentUpload.Schema");
const { paymentRec } = require("../models/payment.modol");
const Authentication = require("../../../middlewares/Authentication");
const { deleteS3Bucket } = require("../models/deleteS3Bucket");
const {
  getBookingGraphData,
  getGraphDayDetail,
} = require("../models/graphData");
const {
  razorpayWebhook,
  createPaymentLink,
  razorpayWebhookAdmin,
} = require("../models/razorpay.model");
const jwt = require("jsonwebtoken");
const Station = require("../../../db/schemas/onboarding/station.schema");
const { sendInvoiceByEmail } = require("../../../utils/emailSend");
const {
  kycApprovalFunction,
  getKycData,
  kycUnverifyFunction,
} = require("../models/kycapproval.model");
const Booking = require("../../../db/schemas/onboarding/booking.schema");
const {
  maintenanceVehicleFunction,
  getMaintenanceVehicle,
} = require("../models/maintenanceVehicle.model");
const {
  timelineFunction,
  timelineFunctionForGet,
  addTimelineNote,
  timelineFunctionServer,
} = require("../models/timeline.model");
const {
  // vehicleChangeInBooking,
  vehicleChange,
  vehicleChangeNew,
  vehicleChangePreview,
} = require("../models/vehicleChange.model");
const { extentBooking } = require("../models/extentBooking.model");
const { forgetPasswordFunction } = require("../models/forgetPassword");
const pickupImage = require("../../../db/schemas/onboarding/pickupImageUpload");
const { whatsappMessage } = require("../../../utils/whatsappMessage");
const {
  sendReminderEmail,
  sendCancelEmail,
} = require("../../../utils/emailSend");
const {
  createAndUpdateGeneral,
  getGeneral,
  manageExtraAddOn,
  getExtraAddOns,
  updateGeneralInfo,
  addAndDeleteTestimonial,
  addAndDeleteSlides,
  postGeneral,
  postAppInfo,
} = require("../models/general.model");
const {
  initiateBooking,
  initiateExtendBooking,
  updateBooking,
  deleteBooking,
  initiateExtendBookingAfterPayment,
  editBooking,
  extendBooking,
  initiateExtensionBooking,
  updateExtendBooking,
  checkAndClearUnpaidExtension,
  rescheduleBooking,
} = require("../models/booking.model");
const {
  uploadImageToBucketForPickupImage,
  deleteImageFromBucket,
  replacePickupImage,
} = require("../models/uploadAndDeleteImage.modal");
const { sendMessageAfterBooking } = require("../../../utils");
const {
  handleStationAddon,
  handleUpdatePayment,
} = require("../models/stationAddon.model");
const { getPolicy, savePolicy } = require("../models/policy.model");
const {
  sendPushNotificationToMany,
  sendPushNotificationUsingUserId,
} = require("../../../utils/pushNotification");
const { getStationMap } = require("../models/vehicles.model");
const { updateVehicleMeter } = require("../../../helper/updateOdoMeterReading");
const {
  toWhatsappUrl,
  buildCompletedMessage,
  buildReminderMessage,
} = require("../../../utils/whatsappTemplates");
const OptionalAuthentication = require("../../../middlewares/OptionalAuthentication");
const { adminOnly } = require("../../../middlewares/AdminCheck");
const MaintenanceRequest = require("../../../db/schemas/onboarding/maintenanceRequest.schema");
const {
  uploadVehicleDocument,
} = require("../../../middlewares/vehicleDocumentUpload");
const {
  uploadDocument,
  listDocuments,
  getDocumentLink,
  updateDocument,
  deleteDocument,
  getSettings,
  updateSettings,
  getMyBookingDocuments,
  getMyBookingDocumentLink,
  streamDocument,
  streamMyBookingDocument,
} = require("../models/vehicleDocument.model");
const { getRequestToken } = require("../../../utils/authCookie.util");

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

// create messages
router.post(
  "/sendBookingDetailesTosocial",
  OptionalAuthentication,
  async (req, res) => {
    vehiclesService.sendBookingDetailesTosocial(req, res);
  },
);

router.post("/createVehicle", Authentication, async (req, res) => {
  vehiclesService.createVehicle(req, res);
});

router.post("/updateMultipleVehicles", Authentication, async (req, res) => {
  updateMultipleVehicles(req, res);
});

router.post("/manageAddOn", Authentication, async (req, res) => {
  manageExtraAddOn(req, res);
});

router.post("/toggle-payment-mode", Authentication, async (req, res) => {
  handleUpdatePayment(req, res);
});

router.post("/updateGeneral", Authentication, async (req, res) => {
  createAndUpdateGeneral(req, res);
});

router.post("/updateGeneralBasic", Authentication, async (req, res) => {
  updateGeneralInfo(req, res);
});

router.post("/updateGeneralTestimonial", Authentication, async (req, res) => {
  addAndDeleteTestimonial(req, res);
});

router.get("/general", async (req, res) => {
  getGeneral(req, res);
});

router.post("/general/settings", Authentication, async (req, res) => {
  postGeneral(req, res);
});

router.post(
  "/general/app-info",
  Authentication,
  adminOnly,
  async (req, res) => {
    postAppInfo(req, res);
  },
);

router.get("/addOn", async (req, res) => {
  getExtraAddOns(req, res);
});

router.post("/createBookingDuration", async (req, res) => {
  vehiclesService.createBookingDuration(req, res);
});

router.post("/createPlan", Authentication, async (req, res) => {
  vehiclesService.createPlan(req, res);
});

router.post("/createInvoice", Authentication, async (req, res) => {
  vehiclesService.createInvoice(req, res);
});

// router.post("/createCoupon", Authentication, async (req, res) => {
//   vehiclesService.createCoupon(req, res);
// });

router.post("/applyCoupon", OptionalAuthentication, async (req, res) => {
  vehiclesService.applyCoupon(req, res);
});

// router.post("/updateCouponCount", OptionalAuthentication, async (req, res) => {
//   vehiclesService.updateCouponCount(req, res);
// });

router.post("/VehicleBookrecode", async (req, res) => {
  vehiclesService.VehicleBookrecode(req, res);
});

router.post("/createStation", Authentication, async (req, res) => {
  vehiclesService.createStation(req, res);
});

router.post(
  "/changeStationWeeklyOff",
  Authentication,
  adminOnly,
  async (req, res) => {
    vehiclesService.updateStationWeeklyOff(req, res);
  },
);

router.post(
  "/vehicle-documents/:vehicleTableId",
  Authentication,
  uploadVehicleDocument,
  uploadDocument,
);

router.get(
  "/vehicle-documents/vehicle/:vehicleTableId",
  Authentication,
  listDocuments,
);

router.get(
  "/vehicle-documents/:documentId/link",
  Authentication,
  getDocumentLink,
);

router.patch(
  "/vehicle-documents/:documentId",
  Authentication,
  adminOnly,
  updateDocument,
);

router.delete(
  "/vehicle-documents/:documentId",
  Authentication,
  adminOnly,
  deleteDocument,
);

router.get(
  "/vehicle-document-settings",
  Authentication,
  adminOnly,
  getSettings,
);

router.patch(
  "/vehicle-document-settings",
  Authentication,
  adminOnly,
  updateSettings,
);

router.get(
  "/vehicle-documents/:documentId/file",
  Authentication,
  streamDocument,
);

router.get(
  "/bookings/:bookingId/vehicle-documents/:documentId/file",
  OptionalAuthentication,
  streamMyBookingDocument,
);

router.get(
  "/bookings/:bookingId/vehicle-documents",
  OptionalAuthentication,
  getMyBookingDocuments,
);

router.get(
  "/bookings/:bookingId/vehicle-documents/:documentId/link",
  OptionalAuthentication,
  getMyBookingDocumentLink,
);

router.post("/create-station-addon", Authentication, async (req, res) => {
  handleStationAddon(req, res);
});

router.post("/searchVehicle", async (req, res) => {
  vehiclesService.searchVehicle(req, res);
});

// GET policy by type
router.get("/all-policy/:type", getPolicy);

// CREATE or UPDATE policy
router.post("/all-policy", Authentication, savePolicy);

// get messages
router.get("/getMessages/:chatId", auth(), async (req, res) => {
  vehiclesService.getMessages(req, res);
});

router.post("/getAllVehicles", async (req, res) => {
  vehiclesService.getAllVehicles(req, res);
});

router.get("/getLocations", async (req, res) => {
  vehiclesService.getLocations(req, res);
});

router.get("/getLocation", async (req, res) => {
  vehiclesService.getLocation(req, res);
});

router.get("/getLocationData", async (req, res) => {
  vehiclesService.getLocationData(req, res);
});

router.get("/getPlanData", async (req, res) => {
  vehiclesService.getPlanData(req, res);
});

router.get("/getVehicleTblData", async (req, res) => {
  vehiclesService.getVehicleTblData(req, res);
});

router.get("/getVehicleTblDataAllStation", async (req, res) => {
  vehiclesService.getVehicleTblDataAllStation(req, res);
});

router.get("/extension/check", async (req, res) => {
  vehiclesService.checkVehicleForExtension(req, res);
});

router.get("/getAllVehiclesAvailable", async (req, res) => {
  vehiclesService.getVehicleTbl(req, res);
});

router.get("/getStationData", async (req, res) => {
  vehiclesService.getStationData(req, res);
});

router.get("/station-map/:stationId", getStationMap);

router.get("/getAllBookingDuration", async (req, res) => {
  vehiclesService.getAllBookingDuration(req, res);
});

router.get("/getVehicleMasterData", async (req, res) => {
  vehiclesService.getVehicleMasterData(req, res);
});

router.post("/createBooking", OptionalAuthentication, async (req, res) => {
  vehiclesService.booking(req, res);
});

router.post("/initiate-booking", OptionalAuthentication, async (req, res) => {
  initiateBooking(req, res);
});

router.post("/initiate-extension", OptionalAuthentication, async (req, res) => {
  initiateExtensionBooking(req, res);
});

router.post(
  "/check-extend-status",
  OptionalAuthentication,
  async (req, res) => {
    checkAndClearUnpaidExtension(req, res);
  },
);

router.post("/delete-booking", async (req, res) => {
  deleteBooking(req, res);
});

router.post("/reschedule-booking", Authentication, async (req, res) => {
  // updateBooking(req, res);
  rescheduleBooking(req, res);
});

router.post("/edit-booking", async (req, res) => {
  editBooking(req, res);
});

router.post("/initiate-extend-booking", async (req, res) => {
  initiateExtendBooking(req, res);
});

router.post("/extend-booking", async (req, res) => {
  extendBooking(req, res);
});

router.post("/confirm-extend-booking", Authentication, async (req, res) => {
  updateExtendBooking(req, res);
});

router.post(
  "/initiate-extend-admin-booking",
  Authentication,
  async (req, res) => {
    initiateExtendBookingAfterPayment(req, res);
  },
);

router.post("/add-timeline-note", Authentication, async (req, res) => {
  addTimelineNote(req, res);
});

router.post("/create-payment-link", async (req, res) => {
  createPaymentLink(req, res);
});

router.post("/updateBooking", async (req, res) => {
  razorpayWebhook(req, res);
});

router.post("/updateAdminBooking", async (req, res) => {
  razorpayWebhookAdmin(req, res);
});

router.get(
  "/check-booking-status/:bookingId",
  OptionalAuthentication,
  async (req, res) => {
    const { bookingId } = req.params;
    const booking = await Booking.findById(bookingId);

    if (!booking) return res.status(404).json({ message: "Booking not found" });

    res.json({
      paymentStatus: booking.paymentStatus,
      bookingStatus: booking.bookingStatus,
    });
  },
);

router.get(
  "/check-booking-status/:bookingId/:action/:extendId",
  async (req, res) => {
    try {
      const { bookingId, action, extendId } = req.params;
      const booking = await Booking.findById(bookingId);

      if (!booking)
        return res.status(404).json({ message: "Booking not found" });

      if (action === "extend" && extendId) {
        const extendIdNum = Number(extendId);

        if (isNaN(extendIdNum)) {
          return res.json({
            message: "Invalid extension ID",
            success: false,
          });
        }
        const bookingPrice = booking.bookingPrice;

        if (
          !bookingPrice?.extendAmount ||
          !Array.isArray(bookingPrice.extendAmount)
        ) {
          return res.json({
            message: "Extension not found",
            success: false,
          });
        }

        const extendBooking =
          bookingPrice?.extendAmount?.find((ext) => ext.id === extendIdNum) ??
          null;
        // const extendBooking =
        //   booking.bookingPrice.extendAmount[
        //     booking.bookingPrice.extendAmount?.length - 1
        //   ] || null;

        if (extendBooking) {
          return res.json({
            status: extendBooking.status,
            success: true,
          });
        } else {
          return res.json({
            message: "extension not found",
            success: false,
          });
        }
      }

      res.json({
        paymentStatus: extendBooking.status,
        bookingStatus: booking.bookingStatus,
        success: true,
      });
    } catch (error) {
      console.error("Error checking booking status:", error);
      return res.status(500).json({
        message: "Internal server error",
        success: false,
      });
    }
  },
);

router.get("/getBookings", OptionalAuthentication, async (req, res) => {
  vehiclesService.getBookings(req, res);
});

//Get Booking for admin
router.get("/getBooking", async (req, res) => {
  vehiclesService.getBooking(req, res);
});

router.get("/getBooking/report", Authentication, async (req, res) => {
  vehiclesService.getBookingExport(req, res);
});

router.get("/booking/active-banner/:userId", async (req, res) => {
  vehiclesService.getActiveBannerBooking(req, res);
});

router.get("/vehicle/station/:stationId", async (req, res) => {
  vehiclesService.getVehiclesByStation(req, res);
});

router.post("/createOrder", async (req, res) => {
  vehiclesService.createOrder(req, res);
});

router.get("/getOrders", async (req, res) => {
  vehiclesService.getOrders(req, res);
});

//getCoupons bookingAvailability
router.get("/getCoupons", Authentication, async (req, res) => {
  vehiclesService.getCoupons(req, res);
});

router.get("/getVehicleBookrecode", async (req, res) => {
  vehiclesService.getVehicleBookrecode(req, res);
});

// Configure Multer to use Memory Storage
const MAX_IMAGE_MB = 4; // Vercel rejects request bodies over 4.5 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024 },
});

const singleUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 },
});

const uploadImage = (req, res, next) =>
  singleUpload.single("image")(req, res, (err) => {
    if (!err) return next();
    return res.json({
      status: 400,
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? `Image is too large. Maximum size is ${MAX_IMAGE_MB} MB.`
          : err.message || "File upload failed",
    });
  });

router.post(
  "/createLocation",
  Authentication,
  uploadImage,
  async (req, res) => {
    if (!req.file) {
      return res
        .status(400)
        .json({ message: "Image is required for a new location." });
    }
    await fileUpload(req, res);
  },
);

router.post(
  "/addSlides",
  Authentication,
  upload.single("image"),
  async (req, res) => {
    const { action } = req.body;

    if (action === "delete") {
      return addAndDeleteSlides(req, res);
    }

    if (!req.file) {
      return res
        .status(400)
        .json({ message: "File upload failed. No file provided." });
    }
    addAndDeleteSlides(req, res);
  },
);

// using this will update the user last location in there document
router.put("/updateLastLocation", async (req, res) => {
  try {
    const { latitude, longitude, id } = req.body;
    // const _id = req.user.id; // from your Authentication middleware
    const _id = id?.trim();

    if (!id) {
      return res.json({
        status: 404,
        message: "user id not found!",
      });
    }

    if (!latitude || !longitude) {
      return res.json({
        status: 400,
        message: "Latitude and longitude required",
      });
    }

    await User.updateOne(
      { _id },
      {
        $set: {
          "lastLocation.latitude": Number(latitude),
          "lastLocation.longitude": Number(longitude),
          "lastLocation.capturedAt": new Date(),
        },
      },
    );

    return res.json({ status: 200, message: "Location updated successfully" });
  } catch (error) {
    return res.json({
      status: 500,
      message: "An error occurred",
      error: error.message,
    });
  }
});

// Update Location (image is optional)
router.put("/updateLocation", Authentication, uploadImage, async (req, res) => {
  await updateLocation(req, res);
});

// router.put("/updateLocation", Authentication, uploadImage, async (req, res) => {
//   const {
//     _id,
//     locationName,
//     locationStatus,
//     latitude,
//     longitude,
//     radiusKm,
//     showLocationName,
//   } = req.body;

//   const obj = {
//     status: 200,
//     message: "location update successfully",
//     data: [],
//   };

//   try {
//     // if (req.file) {
//     //   await fileUpload(req, res);
//     // }
//     // const _id = req.body._id;
//     // const locationName = req.body.locationName;
//     // const locationStatus = req.body.locationStatus;
//     // const latitude = req.body.latitude;
//     // const longitude = req.body.longitude;
//     // const radiusKm = req.body.radiusKm;

//     if (_id) {
//       const find = await Location.findOne({ _id });

//       if (!find) {
//         obj.status = 400;
//         obj.message = "Location id is required";
//         return res.json(obj);
//       }

//       const objData = {};
//       if (locationName) objData.locationName = locationName;
//       if (locationStatus) objData.locationStatus = locationStatus;
//       if (latitude) objData.latitude = Number(latitude);
//       if (longitude) objData.longitude = Number(longitude);
//       if (radiusKm) objData.radiusKm = Number(radiusKm);

//       const parseBool = (v) =>
//         v === undefined || v === ""
//           ? undefined
//           : v === true || v === "true" || v === "1";
//       const showName = parseBool(showLocationName);
//       if (showName !== undefined) objData.showLocationName = showName;

//       if (req.file) {
//         const { imageUrl, imageFileName, error } = await uploadLocationImage(
//           req.file,
//         );
//         if (error) {
//           return res.json({ status: 400, message: error });
//         }
//         objData.locationImage = imageUrl;
//         objData.imageFileName = imageFileName;
//       }

//       await Location.updateOne({ _id }, { $set: objData });

//       if (locationName) {
//         await Station.updateMany(
//           { locationId: _id },
//           { $set: { city: locationName } },
//         );
//       }

//       obj.message = "location updated successfully";
//       obj.status = 200;
//       return res.status(200).json(obj);
//     }
//   } catch (error) {
//     console.error("Error updating location:", error.message);
//     res.json({ message: "An error occurred while updating location" });
//   }
// });

router.delete("/deleteLocation", async (req, res) => {
  const obj = {
    status: 200,
    message: "Location deleted successfully",
    data: [],
  };

  try {
    let _id = req.query._id;

    // Check if _id is provided
    if (!_id) {
      obj.status = 400; // Bad request
      obj.message = "Location _id is required";
      return res.json(obj); // Return the response with status 400
    }

    // Find the location by _id
    const find = await Location.findOne({ _id });

    // If the location is not found
    if (!find) {
      obj.status = 404; // Not found
      obj.message = "Location with the given _id not found";
      return res.json(obj); // Return the response with status 404
    }

    if (find.imageFileName) {
      try {
        // Delete the file from S3
        await deleteS3Bucket(find.imageFileName);
      } catch (error) {
        obj.status = 500;
        obj.message = "Failed to delete associated file from S3";
        return res.json(obj);
      }
    }
    // Delete the location
    await Location.deleteOne({ _id });
    await Log({
      message: `Location with ID ${_id} deleted`,
      functionName: "deleteLoaction",
    });

    //deleteS3Bucket()
    // Success message after deletion
    obj.status = 200;
    obj.message = "Location deleted successfully";
    return res.status(200).json(obj);
  } catch (error) {
    console.error("Error in deleteLocation:", error.message);

    obj.status = 500;
    obj.message = "An error occurred while deleting location";
    return res.json(obj);
  }
});

router.post(
  "/createVehicleMaster",
  Authentication,
  upload.single("image"),
  async (req, res) => {
    if (!req.file) {
      return res.json({
        message: "File upload failed. No file provided.",
        status: 400,
      });
    }
    VehicalfileUpload(req, res);
  },
);

router.put(
  "/updateVehicleMasterwithVehicles",
  Authentication,
  async (req, res) => {
    enableOrDisableVehicles(req, res);
  },
);

router.put(
  "/updateVehicleMaster",
  Authentication,
  upload.single("image"),
  async (req, res) => {
    const obj = {
      status: 200,
      message: "VehicleMaster updated successfully",
      data: [],
    };

    try {
      // If an image is provided, handle the file upload
      if (req.file) {
        await VehicalfileUpload(req, res);
      }

      const {
        _id,
        vehicleName,
        vehicleType,
        vehicleBrand,
        vehicleCategory,
        gstPercentage,
      } = req.body;

      // Check if the `_id` is valid
      if (!_id) {
        obj.message = "Vehicle ID (_id) is required";
        obj.status = 400;
        return res.json(obj);
      }

      if (isNaN(Number(gstPercentage))) {
        obj.message = "gst percentage is not a valid number! try again";
        obj.status = 400;
        return res.json(obj);
      }

      const find = await vehicleMaster.findOne({ _id });
      if (!find) {
        obj.message = "Invalid vehicle ID (_id)";
        obj.status = 400;
        return res.json(obj);
      }

      // Dynamically build the update object
      const updateData = {};
      if (vehicleName) updateData.vehicleName = vehicleName;
      if (vehicleType) updateData.vehicleType = vehicleType;
      if (vehicleBrand) updateData.vehicleBrand = vehicleBrand;
      if (vehicleCategory) updateData.vehicleCategory = vehicleCategory;
      if (gstPercentage) updateData.gstPercentage = Number(gstPercentage);

      // Only perform the update if there is something to update
      if (Object.keys(updateData).length > 0) {
        await vehicleMaster.updateOne(
          { _id },
          { $set: updateData },
          { new: true },
        );
      } else {
        obj.message = "No valid fields provided for update";
        obj.status = 400;
        return res.json(obj);
      }

      obj.message = "VehicleMaster updated successfully";
      obj.status = 200;
      return res.status(200).json(obj);
    } catch (error) {
      console.error("Error updating VehicleMaster:", error.message);

      obj.status = 500;
      obj.message = "An error occurred while updating VehicleMaster";
      return res.json(obj);
    }
  },
);

router.delete("/deleteVehicleMaster", async (req, res) => {
  const obj = {
    status: 200,
    message: "VehicleMaster update successfully",
    data: [],
  };

  try {
    const _id = req.query._id;
    const vehicleMasterId = req.query._id;
    // console.log(_id)
    if (!_id) {
      obj.message = "Invalid vehicle _id";
      obj.status = 400;
      return res.json(obj);
    }

    const find = await vehicleMaster.findOne({ _id });

    if (!find) {
      obj.message = "VehicleMaster with the given _id not found";
      obj.status = 400;
      return res.json(obj);
    }

    if (find.imageFileName) {
      try {
        // Delete the file from S3
        await deleteS3Bucket(find.imageFileName);
      } catch (error) {
        obj.status = 500;
        obj.message = "Failed to delete associated file from S3";
        return res.json(obj);
      }
    }
    //   if(vehicleMasterId)
    //  {const vehicleRec= await vehicleTable.find({vehicleMasterId});
    //                  //  await vehicleTable.deleteMany({vehicleRec})
    //                  console.log(vehicleRec)
    //                   }
    //console.log(vehicleRec)
    await vehicleMaster.deleteOne({ _id });
    await Log({
      message: `VehicleMaster with ID ${_id} deleted`,
      functionName: "deleteVehicleMaster",
    });
    obj.message = "VehicleMaster deleted successfully";
    obj.status = 200;
    return res.status(200).json(obj);
  } catch (error) {
    console.error("Error in deleteVehicleMaster:", error.message);
    obj.status = 500;
    obj.message = "An error occurred while deleting VehicleMaster";
    return res.json(obj);
  }
});

router.get("/getAllVehiclesData/report", Authentication, async (req, res) => {
  getVehicleExport(req, res);
});

router.get("/getAllVehiclesData", async (req, res) => {
  getAllVehiclesData(req, res);
});

router.get("/getAllVehiclesIdsData", Authentication, async (req, res) => {
  getVehicleIds(req, res);
});

router.get("/vehicles/available", async (req, res) => {
  getAvailableVehicleIds(req, res);
});

router.get("/getAllInvoice", Authentication, async (req, res) => {
  vehiclesService.getAllInvoice(req, res);
});

router.post("/validedToken", async (req, res) => {
  // const { token, _id, dataFlag } = req.body;
  // const flag = dataFlag !== undefined ? dataFlag : true;
  // try {
  //   let userId = _id;

  //   if (!userId) {
  //     if (!token) {
  //       return res
  //         .status(401)
  //         .json({ message: "Authentication token is required" });
  //     }

  //     const decoded = jwt.verify(token, process.env.BCRYPT_TOKEN);
  //     req.user = decoded;
  //     userId = req.user.id;
  //   }
  const { _id, dataFlag } = req.body;
  const flag = dataFlag !== undefined ? dataFlag : true;
  const token = getRequestToken(req) || req.body.token;
  try {
    let userId;

    if (token) {
      const decoded = jwt.verify(token, process.env.BCRYPT_TOKEN);
      req.user = decoded;
      // with a token, only an admin may validate/fetch another user by _id
      userId = _id && decoded.userType === "admin" ? _id : decoded.id;
    } else if (_id) {
      // TEMPORARY legacy path: the customer website/app still call this
      // with only an _id. Remove once they send the token.
      console.warn("[validedToken] legacy _id-only call");
      userId = _id;
    } else {
      return res
        .status(401)
        .json({ message: "Authentication token is required" });
    }

    const user = await User.findOne({ _id: userId });

    if ((user?.isDeleted ?? false) === true || user?.status === "inactive") {
      return res.json({ isUserValid: false });
    }

    const userDocument = await Document.findOne({ userId: userId });

    if (!user) {
      return res.json({ isUserValid: false });
    }

    // Manager must have at least one station assigned
    let stationData = null;

    if (String(user.userType || "").toLowerCase() === "manager") {
      stationData = await Station.find({
        $or: [{ userId: user._id }, { fleetIds: user._id }],
        status: "active",
      })
        .select("_id stationId locationId stationName")
        .lean();

      if (!stationData.length) {
        return res.json({
          isUserValid: false,
          message: "No station is assigned to this manager",
        });
      }
    }

    if (user.status === "active" && flag === true) {
      let profileImage = "";
      if (userDocument) {
        const file = userDocument.files?.filter((file) =>
          file?.fileName?.includes("Selfie"),
        );
        if (file) {
          profileImage = file[0]?.imageUrl || "";
        }
      }

      // const newData = { ...user?._doc, profileImage };
      const { password, otp, ...safeUser } = user.toObject();
      const newData = { ...safeUser, profileImage };
      return res.json({ data: newData, isUserValid: true });
    } else if (user.status === "active" && flag === false) {
      return res.json({ isUserValid: true });
    }

    return res.json({ isUserValid: false });
  } catch (error) {
    console.error("Error during token validation:", error.message);
    return res
      .status(401)
      .json({ isUserValid: false, message: "Invalid or expired token" });
  }
});

router.post("/uploadDocument", OptionalAuthentication, (req, res) => {
  upload.array("images", 5)(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_UNEXPECTED_FILE") {
        return res
          .status(400)
          .json({ message: "Too many files uploaded. Max is 5." });
      }
      return res.status(400).json({ message: err.message });
    } else if (err) {
      return res
        .status(500)
        .json({ message: "Something went wrong during file upload." });
    }

    if (!req.files || req.files.length === 0) {
      return res
        .status(400)
        .json({ message: "File upload failed. No files provided." });
    }

    // Proceed to your controller
    documentUpload(req, res);
  });
});

router.post("/deleteDocument", async (req, res) => {
  const response = { status: 200, message: "", data: [] };

  try {
    const { _id, fileName } = req.body;

    // Validate input parameters
    if (!_id || !fileName) {
      response.status = 400;
      response.message = "Both fileName and _id are required";
      return res.json(response);
    }

    // Fetch the document by ID
    const document = await Document.findById(_id);

    if (!document) {
      response.status = 400;
      response.message = "Document not found";
      return res.json(response);
    }

    // Filter out the file with the specified fileName
    const updatedFiles = document.files.filter(
      (file) => file.fileName !== fileName,
    );

    if (fileName) {
      // Delete the file from S3
      //   console.log("enter")
      deleteS3Bucket(fileName);
    }

    if (updatedFiles.length === 0) {
      await Document.deleteOne({ _id });
      await Log({
        message: `Document with ID ${_id} deleted`,
        functionName: "deleteDocument",
      });
      response.message = "Document deleted successfully";
    } else {
      await Document.updateOne({ _id }, { $set: { files: updatedFiles } });
      await Log({
        message: `Document with ID ${_id} deleted`,
        functionName: "deleteDocument",
      });
      response.message = "Document deleted successfully";
    }

    return res.status(200).json(response);
  } catch (error) {
    console.error("Error in deleteDocument:", error.message);
    response.status = 500;
    response.message = "An error occurred while deleting the file";
    return res.json(response);
  }
});

router.get("/getDocument", OptionalAuthentication, async (req, res) => {
  getDocument(req, res);
});

// get All Document
router.get("/getAllDocument", async (req, res) => {
  getAllDocument(req, res);
});

router.post("/emailOtp", async (req, res) => {
  emailOtp(req, res);
});

router.post("/emailverify", async (req, res) => {
  verify(req, res);
});

router.post("/pickupImage", upload.array("images", 7), async (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).send({ message: "No files uploaded." });
  }
  pickupImageUp(req, res);
});

router.post(
  "/upload-pickup-image",
  upload.single("image"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).send({ message: "No files uploaded." });
    }
    uploadImageToBucketForPickupImage(req, res);
  },
);

router.post(
  "/replace-pickup-image",
  upload.single("image"),
  Authentication,
  replacePickupImage,
);

router.post("/start-ride", Authentication, async (req, res) => {
  savePickupImageLinks(req, res);
});

router.post("/delete-image", async (req, res) => {
  deleteImageFromBucket(req, res);
});

router.get("/getPickupImage", OptionalAuthentication, async (req, res) => {
  getPickupImage(req, res);
});

router.get("/getAllPickupImage", async (req, res) => {
  getAllPickupImage(req, res);
});

router.get("/getAllLogs", Authentication, async (req, res) => {
  getAllLogs(req, res);
});

router.get("/getGraphData", Authentication, async (req, res) => {
  getBookingGraphData(req, res);
});

router.get("/getGraphDayDetail", Authentication, async (req, res) => {
  getGraphDayDetail(req, res);
});

router.post("/createOrderId", OptionalAuthentication, async (req, res) => {
  const { amount, booking_id, type } = req.body;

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
      bookingId: booking_id,
      type: type || "",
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

    return res.status(200).send(response.data);
  } catch (error) {
    return res.status(400).send(error.message);
  }
});

router.get("/paymentRec", Authentication, async (req, res) => {
  paymentRec(req, res);
});

router.post(
  "/sendEmailForBookingDetails",
  OptionalAuthentication,
  async (req, res) => {
    vehiclesService.sendOtpByEmailForBooking(req, res);
  },
);

router.post("/kycApproval", Authentication, async (req, res) => {
  kycApprovalFunction(req, res);
});

router.post("/kyc-unverify", Authentication, adminOnly, async (req, res) => {
  kycUnverifyFunction(req, res);
});

router.get("/get-kyc-data", Authentication, async (req, res) => {
  getKycData(req, res);
});

router.post("/forgetPassword", OptionalAuthentication, async (req, res) => {
  forgetPasswordFunction(req, res);
});

router.post(
  "/sendInvoiceByEmail",
  Authentication,
  upload1.single("file"),
  async (req, res) => {
    // `req.file` will contain the file as a buffer
    const { email, firstName, lastName } = req.body;
    const file = req.file;

    // Process the file, then send the email
    const result = await sendInvoiceByEmail({
      email,
      firstName,
      lastName,
      file,
    });

    if (result) {
      return res.status(200).json({ success: true, message: "Invoice sent" });
    } else {
      return res.status(400).json({ success: false, error: result.error });
    }
  },
);

// Update booking route
router.put("/rideUpdate", Authentication, async (req, res) => {
  const USER = req.user;

  const {
    _id,
    endMeterReading,
    rideStatus,
    userId,
    bookingId,
    rideOtp,
    rideEndDate,
    startMeterReading,
    lateFeeBasedOnHour,
    lateFeeBasedOnKM,
    additionalPrice,
    closingDate,
    paymentMode,
    refundAmount,
    endDateTime,
    imageLinks,
  } = req.body;

  const obj = { status: 200, message: "", data: {} };

  try {
    const booking = await Booking.findOne({ _id }).populate(
      "userId",
      "contact firstName lastName",
    );
    let { vehicleBasic, bookingPrice, BookingEndDateAndTime } = booking;

    const station = await Station.findOne({
      stationId: booking.stationId,
    }).select("mapLink googleReviewLink");

    const rideStatusFromBooking = booking?.rideStatus;
    if (rideStatusFromBooking === "completed") {
      obj.status = 400;
      obj.message = "Ride already finished";
      return res.json(obj);
    }

    if (rideStatusFromBooking === "canceled") {
      obj.status = 400;
      obj.message = "Ride already canceled";
      return res.json(obj);
    }

    const openService = await MaintenanceRequest.exists({
      bookingId: booking._id,
      status: { $in: ["pending", "in_progress", "completed"] },
    });
    if (openService) {
      obj.status = 400;
      obj.message =
        "This vehicle is under service. Approve or cancel the service request before ending the ride.";
      return res.json(obj);
    }

    // ─── Server-side KM calculation Start
    const pickupDoc = await pickupImage.findOne({ bookingId });

    const startReading = Number(pickupDoc?.startMeterReading || 0);
    const endReading = Number(endMeterReading || 0);

    if (endReading < startReading) {
      return res.status(400).json({
        status: 400,
        message: `End meter reading must be greater than or equal to ${startReading} Km.`,
      });
    }

    // Sum KMs from all previous vehicles (before any change)
    const previousVehiclesKm = (pickupDoc?.data?.updatedData ?? []).reduce(
      (sum, entry) => {
        return (
          sum +
          Math.max(
            0,
            Number(entry.oldVehicleEndMeterReading || 0) -
              Number(entry.startMeterReading || 0),
          )
        );
      },
      0,
    );

    // KMs on current vehicle
    const currentVehicleKm = Math.max(
      0,
      Number(endMeterReading) - Number(pickupDoc?.startMeterReading || 0),
    );

    const totalDrivenKm = currentVehicleKm + previousVehiclesKm;

    // Calculate allowed KM limit (base + any paid extend limits)
    const paidExtends =
      bookingPrice?.extendAmount?.filter((e) => e.status === "paid") || [];
    const extendKmLimit = paidExtends.reduce(
      (sum, e) => sum + Number(e?.freeLimit || 0),
      0,
    );
    const allowedKm = Number(vehicleBasic?.freeLimit || 0) + extendKmLimit;

    const extraKm = Math.max(0, totalDrivenKm - allowedKm);
    const serverLateFeeBasedOnKM =
      extraKm * Number(vehicleBasic?.extraKmCharge || 0);
    // ─── Server-side KM calculation End

    let lateFeePaymentMethod = "NA";
    let additionFeePaymentMethod = "NA";

    if (lateFeeBasedOnHour !== 0 || serverLateFeeBasedOnKM !== 0) {
      lateFeePaymentMethod = paymentMode;
    }
    if (additionalPrice !== 0) {
      additionFeePaymentMethod = paymentMode;
    }

    let newBookingPrice = {
      ...bookingPrice,
      lateFeeBasedOnHour,
      lateFeeBasedOnKM: serverLateFeeBasedOnKM, // server-calculated, not from frontend
      totalDrivenKm, // stored for records/audit
      additionalPrice,
      lateFeePaymentMethod,
      additionFeePaymentMethod,
    };

    if (refundAmount) {
      newBookingPrice = { ...newBookingPrice, refundAmount };
    }

    if (!rideOtp || rideOtp?.toString().length != 4) {
      await Log({
        message: `Ride OTP is required or invalid ${_id}`,
        functionName: "rideUpdate",
        userId,
      });
      obj.status = 400;
      obj.message = "Ride OTP is required and must be a 4-digit";
      return res.json(obj);
    }

    if (rideOtp != vehicleBasic.endRide) {
      await Log({
        message: `Invalid Otp ${_id}`,
        functionName: "rideUpdate",
        userId,
      });
      obj.status = 400;
      obj.message = "Invalid Otp";
      return res.json(obj);
    }

    // Update pickup image document with end reading
    let parsedImageLinks = [];
    if (imageLinks) {
      if (typeof imageLinks === "string") {
        try {
          parsedImageLinks = JSON.parse(imageLinks);
        } catch {
          return res.json({
            status: 400,
            message: "Invalid imageLinks format",
          });
        }
      } else {
        parsedImageLinks = imageLinks;
      }
      if (!Array.isArray(parsedImageLinks)) {
        return res.json({ status: 400, message: "Invalid imageLinks format" });
      }
    }

    const endFilesObj = {};
    parsedImageLinks.forEach((file, index) => {
      if (!file.fileName || !file.imageUrl) return;
      endFilesObj[`file_${index}`] = {
        fileName: file.fileName,
        imageUrl: file.imageUrl,
      };
    });

    const pickupUpdate = { endMeterReading, rideEndDate };
    if (Object.keys(endFilesObj).length > 0) {
      pickupUpdate.endFiles = endFilesObj;
    }

    await pickupImage.updateOne({ bookingId }, { $set: pickupUpdate });

    // checking whether the full amount is refunded or partial before changing the status to refunded
    let paymentStatus = booking?.paymentStatus;

    const isCouponApplied = !!bookingPrice?.discountCuopon?.couponId;
    const expectedTotal = isCouponApplied
      ? bookingPrice.discountTotalPrice
      : bookingPrice.totalPrice;

    const mainBookingCollected =
      booking.paymentMethod === "partiallyPay"
        ? bookingPrice.userPaid +
          (bookingPrice.AmountLeftAfterUserPaid?.status === "paid"
            ? bookingPrice.AmountLeftAfterUserPaid.amount
            : 0)
        : expectedTotal;

    const paidExtendTotal = (bookingPrice.extendAmount || [])
      .filter((e) => e.status === "paid")
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const paidDiffTotal = (bookingPrice.diffAmount || [])
      .filter((d) => d.status === "paid")
      .reduce(
        (sum, d) => sum + Number(d.amount || 0) - Number(d.refundAmount || 0),
        0,
      );

    const totalCollected =
      mainBookingCollected + paidExtendTotal + paidDiffTotal;

    if (refundAmount > 0 && refundAmount >= totalCollected) {
      paymentStatus = "refunded";
    }
    // if (refundAmount > 0) {
    //   paymentStatus = "refunded";
    // }

    if (closingDate) {
      await Booking.updateOne(
        { _id: ObjectId(_id) },
        {
          $set: {
            rideStatus,
            bookingPrice: newBookingPrice,
            BookingEndDateAndTime: closingDate,
            "extendBooking.originalEndDate": BookingEndDateAndTime,
            "vehicleBasic.RideEnd": Number(endDateTime) || "",
            paymentStatus: paymentStatus,
          },
        },
        { new: true },
      );
    } else {
      await Booking.updateOne(
        { _id: ObjectId(_id) },
        {
          $set: {
            rideStatus,
            bookingPrice: newBookingPrice,
            "vehicleBasic.RideEnd": Number(endDateTime) || "",
            paymentStatus: paymentStatus,
          },
        },
        { new: true },
      );
    }

    // update the vehicle odometer reading
    if (rideStatus === "completed") {
      await updateVehicleMeter(vehicleBasic?.vehicleNumber, endMeterReading);
    }

    await Log({
      message: `Booking with ID ${_id} updated`,
      functionName: "rideUpdate",
      userId,
    });

    // create the timeline on the server
    let timeLineData = null;
    if (rideStatus === "completed") {
      const serverLateFeeAmount =
        Number(lateFeeBasedOnHour || 0) + Number(serverLateFeeBasedOnKM || 0);

      timeLineData = {
        userId: booking.userId?._id,
        bookingId: booking.bookingId,
        currentBooking_id: _id,
        timeLine: [
          {
            title: "Booking Completed",
            refundAmount: Number(refundAmount || 0),
            paymentAmount: serverLateFeeAmount > 0 ? serverLateFeeAmount : 0,
            paymentMode: paymentMode && paymentMode !== "NA" ? paymentMode : "",
            date: Date.now(),
            ...(USER && {
              createdBy: {
                id: USER.id,
                firstName: USER.firstName,
              },
            }),
          },
        ],
      };

      try {
        const timelineResult = await timelineFunctionServer(timeLineData);

        if (timelineResult?.status !== 200) {
          // ride is already completed, so don't fail the request
          console.error("Timeline creation failed:", timelineResult?.message);
          await Log({
            message: `Timeline creation failed for ${_id}: ${timelineResult?.message}`,
            functionName: "rideUpdate",
            userId,
          });
          timeLineData = null;
        }
      } catch (timelineError) {
        console.error("Timeline creation failed:", timelineError);
        await Log({
          message: `Timeline creation failed for ${_id}: ${timelineError.message}`,
          functionName: "rideUpdate",
          userId,
        });
        timeLineData = null;
      }
    }

    obj.status = 200;
    obj.message = `Ride ${
      rideStatus === "canceled"
        ? "Canceled"
        : rideStatus === "ongoing"
          ? "Start"
          : "Completed"
    } successful`;

    const finalExtraCharges =
      Number(bookingPrice.extraAddonPrice || 0) +
      Number(newBookingPrice.lateFeeBasedOnHour || 0) +
      Number(newBookingPrice.lateFeeBasedOnKM || 0) +
      Number(newBookingPrice.additionalPrice || 0);

    const finalAmount =
      expectedTotal +
      Number(newBookingPrice.lateFeeBasedOnHour || 0) +
      Number(newBookingPrice.lateFeeBasedOnKM || 0) +
      Number(newBookingPrice.additionalPrice || 0) +
      paidExtendTotal +
      paidDiffTotal;

    const amountPaid =
      mainBookingCollected +
      Number(newBookingPrice.lateFeeBasedOnHour || 0) +
      Number(newBookingPrice.lateFeeBasedOnKM || 0) +
      Number(newBookingPrice.additionalPrice || 0) +
      paidExtendTotal +
      paidDiffTotal;

    const completedMessage = buildCompletedMessage({
      bookingId: booking.bookingId,
      customerName: `${booking.userId.firstName} ${booking.userId.lastName}`,
      vehicleName: `${booking.vehicleBrand} ${booking.vehicleName}`,
      vehicleNo: vehicleBasic.vehicleNumber,
      pickupDate: formatDate(booking.BookingStartDateAndTime),
      pickupTime: formatTime(booking.BookingStartDateAndTime),
      returnDate: formatDate(rideEndDate),
      returnTime: formatTime(rideEndDate),
      startKm: startReading,
      endKm: endReading,
      totalKm: totalDrivenKm,
      freeKm: allowedKm,
      extraKm: extraKm,
      rentalAmount: bookingPrice.bookingPrice,
      extraCharges: finalExtraCharges,
      discount: bookingPrice.discountPrice,
      extensionCharges: paidExtendTotal,
      vehicleChangeCharges: paidDiffTotal,
      finalAmount: finalAmount,
      amountPaid: amountPaid,
      deposit: vehicleBasic.refundableDeposit,
      depositRefunded: vehicleBasic.refundableDeposit,
      balancePayable: finalAmount - amountPaid,
      reviewLink: station?.googleReviewLink,
    });

    const whatsappUrl = toWhatsappUrl(
      `+91${booking.userId.contact}`,
      completedMessage,
    );

    const response = {
      lateFeeBasedOnHour,
      lateFeeBasedOnKM: serverLateFeeBasedOnKM, // return server value so frontend stays in sync
      totalDrivenKm,
      rideStatus,
      whatsappUrl,
      timeLineData,
    };
    obj.data = response;
    return res.status(200).json(obj);
  } catch (error) {
    console.error("Error during booking update:", error);
    return res.json({
      status: 500,
      message: "Internal server error",
    });
  }
});

router.post("/vehicleChange", Authentication, async (req, res) => {
  vehicleChangeNew(req, res);
});
router.post("/vehicleChangePreview", Authentication, async (req, res) => {
  vehicleChangePreview(req, res);
});

router.post("/maintenanceVehicle", Authentication, async (req, res) => {
  maintenanceVehicleFunction(req, res);
});

router.get("/maintenanceVehicle", Authentication, async (req, res) => {
  getMaintenanceVehicle(req, res);
});

router.post("/createTimeline", OptionalAuthentication, async (req, res) => {
  timelineFunction(req, res);
});

router.get("/getTimelineData", Authentication, async (req, res) => {
  timelineFunctionForGet(req, res);
});

router.post("/extendBooking", async (req, res) => {
  extentBooking(req, res);
});

router.post("/sendReminder", Authentication, async (req, res) => {
  function convertDateString(dateString) {
    if (!dateString) return "Invalid date";

    const date = new Date(dateString);
    if (isNaN(date)) return "Invalid date";

    const options = {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    };

    return date.toLocaleString("en-US", options);
  }

  try {
    const {
      userEmail,
      firstName,
      vehicleName,
      BookingStartDateAndTime,
      bookingId,
      stationName,
      bookingPrice,
      vehicleBasic,
      managerContact,
      contact,
    } = req.body;

    // Fetch station details
    const station = await Station.findOne({ stationName }).select(
      "latitude longitude",
    );
    if (!station) {
      console.error(`Station not found for stationName: ${stationName}`);
      return res
        .status(400)
        .json({ status: 400, message: "Station not found" });
    }

    const { latitude, longitude, mapLink } = station;
    const newMapLink =
      mapLink ||
      `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

    // Calculate total price
    const totalPrice =
      bookingPrice.discountTotalPrice > 0
        ? bookingPrice.discountTotalPrice
        : bookingPrice.totalPrice;
    const refundableDeposit = vehicleBasic.refundableDeposit;

    // Prepare message data for WhatsApp
    const messageData = [
      firstName,
      bookingId,
      convertDateString(BookingStartDateAndTime),
      bookingId,
      stationName,
      newMapLink,
      managerContact,
      totalPrice,
      refundableDeposit,
    ];

    await whatsappMessage([contact], "reminder", messageData);

    const emailResult = await sendReminderEmail(req.body);

    if (!emailResult.success) {
      return res
        .status(500)
        .json({ status: 500, message: "Failed to send email reminder" });
    }

    return res.json({ status: 200, message: "Reminder sent successfully" });
  } catch (error) {
    console.error("Error occurred:", error);
    return res.status(500).send({ status: 500, message: error.message });
  }
});

router.get("/booking/:id/reminder-link", Authentication, async (req, res) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id }).populate([
      { path: "userId", select: "contact firstName lastName" },
      { path: "stationMasterUserId", select: "contact" },
    ]);

    if (!booking) {
      return res
        .status(404)
        .json({ status: 404, message: "Booking not found" });
    }

    const station = await Station.findOne({
      stationId: booking.stationId,
    }).select("mapLink");

    const { vehicleBasic } = booking;

    if (["completed", "refunded", "canceled"].includes(booking.rideStatus)) {
      return res.status(400).json({
        status: 400,
        message: "Reminder not applicable for this booking's current status",
      });
    }

    const reminderMessage = buildReminderMessage({
      customerName: `${booking.userId.firstName} ${booking.userId.lastName}`,
      bookingId: booking.bookingId,
      vehicleName: `${booking.vehicleBrand} ${booking.vehicleName}`,
      vehicleNumber: vehicleBasic.vehicleNumber,
      dropDate: formatDate(booking.BookingEndDateAndTime),
      dropTime: formatTime(booking.BookingEndDateAndTime),
      dropLocation: station?.mapLink,
      lateFee: vehicleBasic.lateFee,
      supportContact: booking.stationMasterUserId?.contact,
    });

    const whatsappUrl = toWhatsappUrl(
      `+91${booking.userId.contact}`,
      reminderMessage,
    );

    return res.json({ status: 200, whatsappUrl });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

router.post("/cancelledBooking", Authentication, async (req, res) => {
  const {
    _id,
    bookingStatus,
    paymentStatus,
    rideStatus,
    notes,
    firstName,
    contact,
    managerContact,
    email,
    managerEmail,
  } = req.body;
  const obj = { status: 200, message: "Data fetched successfully", data: [] };

  try {
    const o = { bookingStatus, paymentStatus, rideStatus, notes };

    const booking = await Booking.findOne({ _id }).populate("userId");
    if (!booking) {
      obj.status = 401;
      obj.message = "Booking not found";
      return res.json(obj);
    }

    if (o.notes && Array.isArray(o.notes) && o.notes.length > 0) {
      o.notes = [...(booking.notes || []), o.notes[0]];
    }

    const UpdatedData = await Booking.findByIdAndUpdate(
      { _id: ObjectId(_id) },
      { $set: o },
      { new: true },
    );

    await Log({
      message: `Booking with ID ${_id} updated`,
      functionName: "cancelledBooking",
    });

    obj.status = 200;
    obj.message = "Booking cancelled successfull";

    const {
      vehicleName,
      BookingStartDateAndTime,
      stationName,
      bookingId,
      bookingPrice,
      userId,
    } = booking;

    const totalPrice =
      bookingPrice.discountTotalPrice > 0
        ? bookingPrice.discountTotalPrice
        : bookingPrice.totalPrice;

    const messageData = [
      userId.firstName,
      vehicleName,
      bookingId,
      BookingStartDateAndTime,
      stationName,
      totalPrice,
      managerContact,
    ];

    // only send the email and notification in production
    if (process.env.NODE_ENV === "production") {
      whatsappMessage([contact], "booking_cancel", messageData);

      sendCancelEmail(
        email,
        userId.firstName,
        vehicleName,
        bookingId,
        BookingStartDateAndTime,
        stationName,
        totalPrice,
        managerContact,
      );
    }

    return res.json(obj);
  } catch (error) {
    return res.json({ status: 500, message: error.message });
  }
});

router.post("/GeneratePaymentToken", Authentication, async (req, res) => {
  const { payload } = req.body;
  if (!payload) {
    return res.status(401).json({ message: "payload is required" });
  }
  try {
    const decoded = jwt.sign(payload, process.env.PAYMENT_TOKEN_SECRET);

    return res.status(200).json({ token: decoded });
  } catch (error) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
});

// notification routes
router.post("/send-notification", async (req, res) => {
  const { bookingId } = req.body;
  return sendMessageAfterBooking(bookingId);
});

router.post("/notifications/send", async (req, res) => {
  try {
    const { userId, userIds, title, message, data } = req.body;

    // Bulk send
    if (Array.isArray(userIds) && userIds.length > 0) {
      const result = await sendPushNotificationToMany(
        userIds,
        title,
        message,
        data,
      );
      return res.status(200).json({ success: true, ...result });
    }

    // Single send
    if (userId) {
      const result = await sendPushNotificationUsingUserId(
        userId,
        title,
        message,
        data,
      );
      return res
        .status(result.success ? 200 : 400)
        .json({ success: result.success, result });
    }

    return res
      .status(400)
      .json({ success: false, message: "Provide either userId or userIds[]" });
  } catch (err) {
    console.error("Notification send error:", err);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
});

// log route
router.post("/log-error", async (req, res) => {
  const { message, functionName, userId, platform, otherInfo } = req.body;
  return Log({ message, functionName, userId, platform, otherInfo });
});

module.exports = router;
