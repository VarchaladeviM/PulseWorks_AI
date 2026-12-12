const path = require('path');
const multer = require('multer');

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const imageMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const documentMimeTypes = [
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
];
const allowedMimeTypes = [...imageMimeTypes, ...documentMimeTypes];

const extensionToMime = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
};

function resolveAttachmentMimeType(file) {
  if (allowedMimeTypes.includes(file.mimetype)) {
    return file.mimetype;
  }

  // Some browsers/OS combinations send text/markdown or CSV as octet-stream or x-markdown.
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (
    ext &&
    extensionToMime[ext] &&
    ['application/octet-stream', 'text/x-markdown', 'application/vnd.ms-excel', ''].includes(file.mimetype || '')
  ) {
    return extensionToMime[ext];
  }

  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter(req, file, callback) {
    const resolvedMime = resolveAttachmentMimeType(file);
    if (!resolvedMime) {
      const error = new Error(
        'Only JPEG, PNG, WEBP, GIF images and PDF, TXT, MD, CSV, JSON documents are allowed'
      );
      error.statusCode = 400;
      return callback(error);
    }
    file.mimetype = resolvedMime;
    return callback(null, true);
  },
});

// Check actual file signatures for binary files and validate UTF-8 text for documents.
function hasValidImageSignature(buffer, mimeType) {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === 'image/gif') {
    const header = buffer.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (mimeType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function hasValidAttachmentSignature(buffer, mimeType) {
  if (!buffer || buffer.length === 0) return false;

  if (imageMimeTypes.includes(mimeType)) {
    return hasValidImageSignature(buffer, mimeType);
  }

  if (mimeType === 'application/pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }

  if (['text/plain', 'text/markdown', 'text/csv', 'application/json'].includes(mimeType)) {
    if (buffer.includes(0)) return false;
    const text = buffer.toString('utf8');
    if (mimeType === 'application/json') {
      try {
        JSON.parse(text);
      } catch {
        return false;
      }
    }
    return text.trim().length > 0;
  }

  return false;
}

module.exports = {
  upload,
  hasValidImageSignature,
  hasValidAttachmentSignature,
  resolveAttachmentMimeType,
  imageMimeTypes,
  documentMimeTypes,
  allowedMimeTypes,
  MAX_FILE_SIZE,
};
