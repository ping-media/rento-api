const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const vehicleDocumentSettingSchema = new Schema(
  {
    // always "global", so there is only one settings record
    key: {
      type: String,
      default: "global",
      unique: true,
    },
    // Level 1: global ON/OFF
    allowCustomerView: {
      type: Boolean,
      default: false,
    },
    // Level 2: which document categories customers can see
    visibleDocumentTypes: {
      type: [String],
      enum: ["rc", "insurance", "puc", "fitness", "service_invoice", "others"],
      default: [],
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true },
);

const vehicleDocumentSetting = mongoose.model(
  "vehicleDocumentSetting",
  vehicleDocumentSettingSchema,
);

module.exports = vehicleDocumentSetting;
