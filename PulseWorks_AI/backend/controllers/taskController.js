const Task = require('../models/Task');
const cloudinary = require('../config/cloudinary');
const { hasValidImageSignature } = require('../middleware/upload');
const asyncHandler = require('../utils/asyncHandler');
const { pickAllowed, isValidObjectId } = require('../utils/clean');

const fields = ['title', 'description', 'priority', 'status', 'dueDate', 'createdBy'];

exports.createTask = asyncHandler(async (req, res) => {
  const data = pickAllowed(req.body, fields);
  const task = await Task.create(data);
  res.status(201).json({ success: true, data: task });
});

exports.getTasks = asyncHandler(async (req, res) => {
  const tasks = await Task.find().sort({ createdAt: -1 }).populate('createdBy', 'name email');
  res.json({ success: true, count: tasks.length, data: tasks });
});

exports.getTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid task ID' });
  const task = await Task.findById(req.params.id).populate('createdBy', 'name email');
  if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
  res.json({ success: true, data: task });
});

exports.updateTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid task ID' });
  const data = pickAllowed(req.body, fields.filter((field) => field !== 'createdBy'));
  const task = await Task.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true, context: 'query' });
  if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
  res.json({ success: true, data: task });
});

exports.deleteTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid task ID' });
  const task = await Task.findByIdAndDelete(req.params.id);
  if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
  res.json({ success: true, message: 'Task deleted successfully' });
});


// Upload one image attachment (maximum 5 MB) to Cloudinary and save its HTTPS URL in MongoDB.
exports.uploadTaskAttachment = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid task ID' });
  }
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Please select an image attachment' });
  }
  if (!hasValidImageSignature(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ success: false, message: 'The uploaded file is not a valid supported image' });
  }

  const task = await Task.findById(req.params.id);
  if (!task) return res.status(404).json({ success: false, message: 'Task not found' });

  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return res.status(503).json({ success: false, message: 'Cloudinary is not configured. Add Cloudinary credentials to the backend .env file.' });
  }

  const uploaded = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder: 'pulseworks/task-attachments',
      resource_type: 'image',
      use_filename: false,
      unique_filename: true,
      overwrite: false
    }, (error, result) => error ? reject(error) : resolve(result));
    stream.end(req.file.buffer);
  });

  const attachment = {
    url: uploaded.secure_url,
    publicId: uploaded.public_id,
    originalName: req.file.originalname.replace(/[\\/\0]/g, '').slice(0, 255),
    mimeType: req.file.mimetype,
    size: req.file.size
  };

  try {
    task.attachments.push(attachment);
    await task.save();
  } catch (error) {
    // Avoid leaving an unreferenced Cloudinary file if MongoDB save fails.
    await cloudinary.uploader.destroy(uploaded.public_id, { resource_type: 'image' }).catch(() => {});
    throw error;
  }

  res.status(201).json({
    success: true,
    message: 'Task attachment uploaded successfully',
    data: { taskId: task._id, attachment: task.attachments[task.attachments.length - 1] }
  });
});
