const multer = require('multer');
const { isCloudinaryReady, uploadBuffer } = require('../config/cloudinary');
const { sendError } = require('../utils/validate');

const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

// Keep the file in memory only (Vercel has no disk we can keep files on)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1 },
}).single('file');

// Find the real file type from its first bytes ("magic numbers").
// The file name and the browser's type can be faked, the bytes can't.
// SVG is not allowed on purpose: it can contain scripts.
const detectType = (buffer) => {
  const startsWith = (bytes, offset = 0) =>
    bytes.every((byte, i) => buffer[offset + i] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return 'image';                    // JPG
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image'; // PNG
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return 'image'; // WEBP
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';           // %PDF-
  return null;
};

// Run multer and turn its errors into clear 400 messages
const receiveFile = (req, res, next) => {
  upload(req, res, (error) => {
    if (!error) return next();

    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'File is too big (max 2 MB)' });
    }
    if (error instanceof multer.MulterError) {
      return res.status(400).json({ message: 'Send one file in the "file" field' });
    }
    sendError(res, error);
  });
};

// Upload a logo or document to Cloudinary (Exhibitor only)
// Route: POST /api/upload   (multipart/form-data, field name "file")
// Returns the link; the frontend then saves it with PUT /api/users/profile.
const uploadFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please choose a file' });
    }

    const type = detectType(req.file.buffer);

    if (!type) {
      return res.status(400).json({ message: 'Only JPG, PNG, WEBP images or PDF files are allowed' });
    }

    if (!isCloudinaryReady()) {
      console.error('Cloudinary keys are missing in .env');
      return res.status(500).json({ message: 'Upload is not set up on the server' });
    }

    const result = await uploadBuffer(req.file.buffer, {
      folder: `eventsphere/${req.user._id}`,
      resource_type: type === 'pdf' ? 'raw' : 'image',
    });

    res.status(201).json({
      url: result.secure_url,
      name: req.file.originalname,
      type,
    });
  } catch (error) {
    sendError(res, error);
  }
};

module.exports = { receiveFile, uploadFile };
