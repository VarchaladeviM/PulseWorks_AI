const mongoose = require('mongoose');

const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
];

const attachmentSchema = new mongoose.Schema({
  url: { type: String, required: true, trim: true },
  publicId: { type: String, required: true, trim: true },
  originalName: { type: String, required: true, trim: true, maxlength: 255 },
  mimeType: { type: String, required: true, enum: ALLOWED_ATTACHMENT_MIME_TYPES },
  resourceType: { type: String, enum: ['image', 'raw'], default: 'image' },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  vectorStatus: {
    type: String,
    enum: ['not_applicable', 'indexed', 'failed'],
    default: 'not_applicable',
  },
  vectorProvider: {
    type: String,
    enum: ['none', 'pinecone', 'mongodb'],
    default: 'none',
  },
  indexedChunks: { type: Number, default: 0, min: 0 },
  extractedPreview: { type: String, trim: true, maxlength: 500, default: '' },
  uploadedAt: { type: Date, default: Date.now },
}, { _id: true });

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  aiSummary: { type: String, trim: true, maxlength: 1000, default: '' },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  status: { type: String, enum: ['Pending', 'In Progress', 'Completed'], default: 'Pending' },
  dueDate: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  attachments: { type: [attachmentSchema], default: [] },
}, { timestamps: true, versionKey: false, strict: 'throw' });

module.exports = mongoose.model('Task', taskSchema);
module.exports.ALLOWED_ATTACHMENT_MIME_TYPES = ALLOWED_ATTACHMENT_MIME_TYPES;
