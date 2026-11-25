const multer = require("multer");

const MAX_DOC_MB = 10;

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOC_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(new Error("Only PDF, JPG, PNG or WEBP files are allowed"));
    }
    cb(null, true);
  },
});

// Wrapper so multer errors return clean JSON instead of crashing the route
const uploadVehicleDocument = (req, res, next) => {
  upload.single("document")(req, res, (err) => {
    if (err) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? `File too large. Max ${MAX_DOC_MB} MB allowed`
          : err.message;
      return res.status(400).json({ success: false, message });
    }
    next();
  });
};

module.exports = { uploadVehicleDocument };
