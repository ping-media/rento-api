const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const DOCUMENT_TYPES = [
  "rc",
  "insurance",
  "puc",
  "fitness",
  "service_invoice",
  "others",
];

const vehicleDocumentSchema = new Schema(
  {
    vehicleTableId: {
      type: Schema.Types.ObjectId,
      ref: "vehicleTable",
      required: true,
    },
    documentType: {
      type: String,
      enum: DOCUMENT_TYPES,
      required: true,
    },
    title: {
      type: String,
      trim: true,
      default: "",
    },
    // S3 object key, NOT a public url
    fileKey: {
      type: String,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    // per-document switch (admin can hide a single document)
    isVisibleToCustomer: {
      type: Boolean,
      default: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

vehicleDocumentSchema.index({ vehicleTableId: 1, isDeleted: 1 });
vehicleDocumentSchema.index({
  vehicleTableId: 1,
  documentType: 1,
  isDeleted: 1,
});

const vehicleDocument = mongoose.model(
  "vehicleDocument",
  vehicleDocumentSchema,
);

module.exports = vehicleDocument;
module.exports.DOCUMENT_TYPES = DOCUMENT_TYPES;
