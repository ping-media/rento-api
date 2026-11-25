const {
  DeleteObjectCommand,
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const crypto = require("crypto");
const path = require("path");

require("dotenv").config();

const {
  AWS_REGION,
  AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY,
  AWS_BUCKET_NAME,
} = process.env;

if (
  !AWS_REGION ||
  !AWS_ACCESS_KEY_ID ||
  !AWS_SECRET_ACCESS_KEY ||
  !AWS_BUCKET_NAME
) {
  console.error(
    "Missing required environment variables for AWS configuration.",
  );
  process.exit(1);
}

// Configure AWS S3 Client
const s3 = new S3Client({
  region: AWS_REGION,
  credentials: {
    accessKeyId: AWS_ACCESS_KEY_ID,
    secretAccessKey: AWS_SECRET_ACCESS_KEY,
  },
});

// Vehicle documents (private bucket)
const VEHICLE_DOC_PREFIX = "vehicle-documents";

// Uploads a buffer (from multer memoryStorage) and returns the S3 key.
// No ACL is set, so the object stays private.
const uploadVehicleDocumentToS3 = async ({
  buffer,
  mimeType,
  originalName,
  vehicleTableId,
}) => {
  const ext = path.extname(originalName || "").toLowerCase();
  const fileKey = `${VEHICLE_DOC_PREFIX}/${vehicleTableId}/${Date.now()}-${crypto.randomUUID()}${ext}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: AWS_BUCKET_NAME,
      Key: fileKey,
      Body: buffer,
      ContentType: mimeType,
    }),
  );

  return fileKey;
};

// Returns the S3 object body as a stream (used to proxy PDFs through the API)
const getVehicleDocumentStream = async (fileKey) => {
  const result = await s3.send(
    new GetObjectCommand({ Bucket: AWS_BUCKET_NAME, Key: fileKey }),
  );
  return result.Body; // Node readable stream
};

// Deletes any object by key. If you already have a delete helper that
// takes a key, reuse that one and skip this.
const deleteVehicleDocumentFromS3 = async (fileKey) => {
  await s3.send(
    new DeleteObjectCommand({
      Bucket: AWS_BUCKET_NAME,
      Key: fileKey,
    }),
  );
};

// Returns a short-lived download link (default 5 minutes).
const getVehicleDocumentSignedUrl = async (
  fileKey,
  fileName = "document",
  expiresInSeconds = 300,
  inline = false,
) => {
  // keep the header safe: remove quotes and line breaks
  const safeName = String(fileName).replace(/["\r\n]/g, "");

  const command = new GetObjectCommand({
    Bucket: AWS_BUCKET_NAME,
    Key: fileKey,
    ResponseContentDisposition: `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    // ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`,
  });

  return getSignedUrl(s3, command, { expiresIn: expiresInSeconds });
};

module.exports = {
  uploadVehicleDocumentToS3,
  deleteVehicleDocumentFromS3,
  getVehicleDocumentSignedUrl,
  getVehicleDocumentStream,
};
