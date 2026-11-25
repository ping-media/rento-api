const mongoose = require("mongoose");
const vehicleTable = require("../../../db/schemas/onboarding/vehicle-table.schema");
const vehicleDocument = require("../../../db/schemas/onboarding/vehicleDocument.schema");
const Booking = require("../../../db/schemas/onboarding/booking.schema");
const vehicleDocumentSetting = require("../../../db/schemas/onboarding/vehicleDocumentSetting.schema");
const {
  DOCUMENT_TYPES,
} = require("../../../db/schemas/onboarding/vehicleDocument.schema");
const {
  uploadVehicleDocumentToS3,
  deleteVehicleDocumentFromS3,
  getVehicleDocumentSignedUrl,
  getVehicleDocumentStream,
} = require("./vehicleDocumentUpload.model");

const uploadDocument = async (req, res) => {
  let fileKey = null;

  try {
    const { vehicleTableId } = req.params;
    const {
      documentType,
      title,
      expiryDate,
      isVisibleToCustomer,
      replaceDocumentId,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(vehicleTableId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid vehicle id" });
    }

    if (!req.file) {
      return res
        .status(400)
        .json({ success: false, message: "Document file is required" });
    }

    if (!DOCUMENT_TYPES.includes(documentType)) {
      return res.status(400).json({
        success: false,
        message: `documentType must be one of: ${DOCUMENT_TYPES.join(", ")}`,
      });
    }

    if (expiryDate && isNaN(new Date(expiryDate).getTime())) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid expiryDate" });
    }

    const vehicle = await vehicleTable.findById(vehicleTableId).select("_id");
    if (!vehicle) {
      return res
        .status(404)
        .json({ success: false, message: "Vehicle not found" });
    }

    // replace flow: the old document must be the same vehicle and same type
    let oldDoc = null;
    if (
      replaceDocumentId &&
      mongoose.Types.ObjectId.isValid(replaceDocumentId)
    ) {
      oldDoc = await vehicleDocument.findOne({
        _id: replaceDocumentId,
        vehicleTableId,
        documentType,
        isDeleted: false,
      });
    }

    // only admin decides visibility; a replacement keeps the old document's setting
    const isAdminUser = req.user?.userType === "admin";
    const visible = oldDoc
      ? oldDoc.isVisibleToCustomer
      : isAdminUser
        ? isVisibleToCustomer !== "false"
        : true;

    fileKey = await uploadVehicleDocumentToS3({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      originalName: req.file.originalname,
      vehicleTableId,
    });

    const doc = await vehicleDocument.create({
      vehicleTableId,
      documentType,
      title: title || "",
      fileKey,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      expiryDate: expiryDate ? new Date(expiryDate) : null,
      // multipart sends strings, so compare against "false"
      isVisibleToCustomer: visible,
      uploadedBy: req.user.id,
    });

    // remove the replaced document (a failure here must not fail the upload)
    if (oldDoc) {
      try {
        await deleteVehicleDocumentFromS3(oldDoc.fileKey);
        oldDoc.isDeleted = true;
        oldDoc.deletedAt = new Date();
        await oldDoc.save();
      } catch (replaceErr) {
        console.error("Replace cleanup failed:", replaceErr);
      }
    }

    // never return fileKey or any url to the client
    return res.status(201).json({
      success: true,
      message: "Document uploaded successfully",
      data: {
        _id: doc._id,
        vehicleTableId: doc.vehicleTableId,
        documentType: doc.documentType,
        title: doc.title,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        expiryDate: doc.expiryDate,
        isVisibleToCustomer: doc.isVisibleToCustomer,
        createdAt: doc.createdAt,
      },
    });
  } catch (error) {
    // if the DB save failed after S3 upload, remove the orphan file
    if (fileKey) {
      try {
        await deleteVehicleDocumentFromS3(fileKey);
      } catch (cleanupErr) {
        console.error("S3 cleanup failed:", cleanupErr);
      }
    }
    console.error("uploadDocument error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to upload document" });
  }
};

// List all documents of a vehicle (admin view, includes hidden ones)
const listDocuments = async (req, res) => {
  try {
    const { vehicleTableId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(vehicleTableId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid vehicle id" });
    }

    const docs = await vehicleDocument
      .find({ vehicleTableId, isDeleted: false })
      .select("-fileKey -isDeleted -deletedAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, data: docs });
  } catch (error) {
    console.error("listDocuments error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch documents" });
  }
};

// Get a short-lived link so admin can preview/download one document
const getDocumentLink = async (req, res) => {
  try {
    const { documentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document id" });
    }

    const doc = await vehicleDocument.findOne({
      _id: documentId,
      isDeleted: false,
    });
    if (!doc) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    const url = await getVehicleDocumentSignedUrl(
      doc.fileKey,
      doc.fileName,
      300,
      true,
    );

    return res.status(200).json({
      success: true,
      data: { url, expiresInSeconds: 300 },
    });
  } catch (error) {
    console.error("getDocumentLink error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to generate link" });
  }
};

// Update title, expiry date, or visibility of one document
const updateDocument = async (req, res) => {
  try {
    const { documentId } = req.params;
    const { title, expiryDate, isVisibleToCustomer } = req.body;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document id" });
    }

    const update = {};

    if (title !== undefined) {
      update.title = String(title).trim();
    }

    if (expiryDate !== undefined) {
      if (expiryDate === null || expiryDate === "") {
        update.expiryDate = null;
      } else if (isNaN(new Date(expiryDate).getTime())) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid expiryDate" });
      } else {
        update.expiryDate = new Date(expiryDate);
      }
    }

    if (isVisibleToCustomer !== undefined) {
      if (typeof isVisibleToCustomer !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "isVisibleToCustomer must be true or false",
        });
      }
      update.isVisibleToCustomer = isVisibleToCustomer;
    }

    if (Object.keys(update).length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "Nothing to update" });
    }

    const doc = await vehicleDocument
      .findOneAndUpdate(
        { _id: documentId, isDeleted: false },
        { $set: update },
        { new: true },
      )
      .select("-fileKey -isDeleted -deletedAt")
      .lean();

    if (!doc) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Document updated successfully",
      data: doc,
    });
  } catch (error) {
    console.error("updateDocument error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update document" });
  }
};

// Delete a document (removes the file from S3, soft-deletes the record)
const deleteDocument = async (req, res) => {
  try {
    const { documentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document id" });
    }

    const doc = await vehicleDocument.findOne({
      _id: documentId,
      isDeleted: false,
    });
    if (!doc) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    // delete from S3 first; if this fails, the record stays and admin can retry
    await deleteVehicleDocumentFromS3(doc.fileKey);

    doc.isDeleted = true;
    doc.deletedAt = new Date();
    await doc.save();

    return res
      .status(200)
      .json({ success: true, message: "Document deleted successfully" });
  } catch (error) {
    console.error("deleteDocument error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete document" });
  }
};

// Returns the single global settings record, creating it with safe
// defaults (customer view OFF, no visible types) if it doesn't exist yet.
const getGlobalSettings = async () => {
  return vehicleDocumentSetting
    .findOneAndUpdate(
      { key: "global" },
      { $setOnInsert: { allowCustomerView: false, visibleDocumentTypes: [] } },
      { new: true, upsert: true },
    )
    .lean();
};
// const getGlobalSettings = getGlobalSettings;

const getSettings = async (req, res) => {
  try {
    const settings = await getGlobalSettings();

    return res.status(200).json({
      success: true,
      data: {
        allowCustomerView: settings.allowCustomerView,
        visibleDocumentTypes: settings.visibleDocumentTypes,
        availableDocumentTypes: DOCUMENT_TYPES,
        updatedAt: settings.updatedAt,
      },
    });
  } catch (error) {
    console.error("getSettings error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch settings" });
  }
};

const updateSettings = async (req, res) => {
  try {
    const { allowCustomerView, visibleDocumentTypes } = req.body;
    const update = { updatedBy: req.user.id };

    if (allowCustomerView !== undefined) {
      if (typeof allowCustomerView !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "allowCustomerView must be true or false",
        });
      }
      update.allowCustomerView = allowCustomerView;
    }

    if (visibleDocumentTypes !== undefined) {
      if (!Array.isArray(visibleDocumentTypes)) {
        return res.status(400).json({
          success: false,
          message: "visibleDocumentTypes must be an array",
        });
      }

      const invalid = visibleDocumentTypes.filter(
        (t) => !DOCUMENT_TYPES.includes(t),
      );
      if (invalid.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid document types: ${invalid.join(", ")}. Allowed: ${DOCUMENT_TYPES.join(", ")}`,
        });
      }

      // remove duplicates
      update.visibleDocumentTypes = [...new Set(visibleDocumentTypes)];
    }

    if (Object.keys(update).length === 1) {
      return res
        .status(400)
        .json({ success: false, message: "Nothing to update" });
    }

    const settings = await vehicleDocumentSetting
      .findOneAndUpdate(
        { key: "global" },
        { $set: update },
        { new: true, upsert: true },
      )
      .lean();

    return res.status(200).json({
      success: true,
      message: "Settings updated successfully",
      data: {
        allowCustomerView: settings.allowCustomerView,
        visibleDocumentTypes: settings.visibleDocumentTypes,
        updatedAt: settings.updatedAt,
      },
    });
  } catch (error) {
    console.error("updateSettings error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update settings" });
  }
};

// Customer access
// Finds the vehicle this customer may access documents for.
// Returns { vehicleTableId } or { error: { status, message } }.

// Reads the logged-in user's _id sent by the app/website.
// Customer GET routes send it as ?userId=..., other methods can send it in the body.
// If you later add tokens, change only this function.
const getRequestUserId = (req) => {
  const userId = req.query.userId || (req.body && req.body.userId);
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return null;
  return String(userId);
};

const getCustomerAccess = async (userId, bookingRef) => {
  // accept either the Mongo _id or your custom bookingId string
  const query = {
    userId,
    rideStatus: "ongoing",
    bookingStatus: { $ne: "canceled" },
  };
  if (mongoose.Types.ObjectId.isValid(bookingRef)) {
    query.$or = [{ _id: bookingRef }, { bookingId: bookingRef }];
  } else {
    query.bookingId = bookingRef;
  }

  const found = await Booking.findOne(query)
    .select("vehicleTableId vehicleAssigned")
    .lean();

  if (!found || !found.vehicleAssigned || !found.vehicleTableId) {
    return {
      error: {
        status: 403,
        message: "Vehicle documents are available only during an ongoing ride",
      },
    };
  }

  return { vehicleTableId: found.vehicleTableId };
};

const getMyBookingDocuments = async (req, res) => {
  try {
    const userId = getRequestUserId(req);
    if (!userId) {
      return res
        .status(400)
        .json({ success: false, message: "Valid userId is required" });
    }

    const access = await getCustomerAccess(userId, req.params.bookingId);
    if (access.error) {
      return res
        .status(access.error.status)
        .json({ success: false, message: access.error.message });
    }

    const settings = await getGlobalSettings();

    // global switch OFF, or no types enabled: nothing to show
    if (
      !settings.allowCustomerView ||
      settings.visibleDocumentTypes.length === 0
    ) {
      return res
        .status(200)
        .json({ success: true, available: false, data: [] });
    }

    const docs = await vehicleDocument
      .find({
        vehicleTableId: access.vehicleTableId,
        isDeleted: false,
        isVisibleToCustomer: true,
        documentType: { $in: settings.visibleDocumentTypes },
      })
      .select("documentType title fileName mimeType fileSize expiryDate")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      available: docs.length > 0,
      data: docs,
    });
  } catch (error) {
    console.error("getMyBookingDocuments error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch documents" });
  }
};

const getMyBookingDocumentLink = async (req, res) => {
  try {
    const { bookingId, documentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document id" });
    }

    const userId = getRequestUserId(req);
    if (!userId) {
      return res
        .status(400)
        .json({ success: false, message: "Valid userId is required" });
    }

    const access = await getCustomerAccess(userId, bookingId);
    if (access.error) {
      return res
        .status(access.error.status)
        .json({ success: false, message: access.error.message });
    }

    const settings = await getGlobalSettings();
    if (!settings.allowCustomerView) {
      return res
        .status(403)
        .json({ success: false, message: "Document access is disabled" });
    }

    // all rules in one query: same vehicle, not deleted, visible, type enabled
    const doc = await vehicleDocument.findOne({
      _id: documentId,
      vehicleTableId: access.vehicleTableId,
      isDeleted: false,
      isVisibleToCustomer: true,
      documentType: { $in: settings.visibleDocumentTypes },
    });

    if (!doc) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    // inline = the browser displays the file instead of downloading it
    const url = await getVehicleDocumentSignedUrl(
      doc.fileKey,
      doc.fileName,
      120,
      true,
    );

    return res.status(200).json({
      success: true,
      data: { url, expiresInSeconds: 120 },
    });
  } catch (error) {
    console.error("getMyBookingDocumentLink error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to generate link" });
  }
};

// Admin / manager: stream the PDF through the API
const streamDocument = async (req, res) => {
  try {
    const { documentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document id" });
    }

    const doc = await vehicleDocument.findOne({
      _id: documentId,
      isDeleted: false,
    });
    if (!doc) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    const stream = await getVehicleDocumentStream(doc.fileKey);
    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "private, no-store");
    stream.pipe(res);
  } catch (error) {
    console.error("streamDocument error:", error);
    if (!res.headersSent) {
      res
        .status(500)
        .json({ success: false, message: "Failed to load document" });
    }
  }
};

// Customer: same access rules as the link route, then stream
const streamMyBookingDocument = async (req, res) => {
  try {
    const { bookingId, documentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid document id" });
    }

    const userId = getRequestUserId(req);
    if (!userId) {
      return res
        .status(400)
        .json({ success: false, message: "Valid userId is required" });
    }

    const access = await getCustomerAccess(userId, bookingId);
    if (access.error) {
      return res
        .status(access.error.status)
        .json({ success: false, message: access.error.message });
    }

    const settings = await getGlobalSettings();
    if (!settings.allowCustomerView) {
      return res
        .status(403)
        .json({ success: false, message: "Document access is disabled" });
    }

    const doc = await vehicleDocument.findOne({
      _id: documentId,
      vehicleTableId: access.vehicleTableId,
      isDeleted: false,
      isVisibleToCustomer: true,
      documentType: { $in: settings.visibleDocumentTypes },
    });
    if (!doc) {
      return res
        .status(404)
        .json({ success: false, message: "Document not found" });
    }

    const stream = await getVehicleDocumentStream(doc.fileKey);
    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "private, no-store");
    stream.pipe(res);
  } catch (error) {
    console.error("streamMyBookingDocument error:", error);
    if (!res.headersSent) {
      res
        .status(500)
        .json({ success: false, message: "Failed to load document" });
    }
  }
};

module.exports = {
  uploadDocument,
  updateDocument,
  listDocuments,
  getDocumentLink,
  deleteDocument,
  getGlobalSettings,
  getSettings,
  updateSettings,
  getMyBookingDocuments,
  getMyBookingDocumentLink,
  streamDocument,
  streamMyBookingDocument,
};
