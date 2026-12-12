const mongoose = require('mongoose');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const cloudinary = require('../config/cloudinary');
const { hasValidAttachmentSignature } = require('../middleware/upload');
const {
  isDocumentMimeType,
  extractTextFromBuffer,
  chunkText,
} = require('../services/documentParser');
const { generateEmbeddings } = require('../services/embeddingService');
const {
  upsertDocumentChunks,
  deleteAttachmentVectors,
} = require('../services/vectorStore');
const asyncHandler = require('../utils/asyncHandler');
const { pickAllowed, isValidObjectId } = require('../utils/clean');

const fields = [
  'title',
  'description',
  'aiSummary',
  'priority',
  'status',
  'dueDate'
];

const isAdmin = (user) => user.role === 'admin';

const taskFilter = (user, taskId) => {
  if (isAdmin(user)) {
    return { _id: taskId };
  }

  return {
    _id: taskId,
    createdBy: user._id
  };
};

// Save activity and broadcast through Socket.io
const createActivity = async (req, action, description, taskId) => {
  try {
    const activity = await Activity.create({
      user: req.user._id,
      action,
      description,
      taskId
    });

    const populatedActivity = await Activity.findById(activity._id)
      .populate('user', 'name email role');

    const io = req.app.get('io');

    if (io) {
      io.to('workspace').emit('activity:new', populatedActivity);
      io.to('workspace').emit('notification:new', {
        id: populatedActivity._id,
        type: 'activity',
        action,
        title: `Task ${action}`,
        message: description,
        user: populatedActivity.user,
        taskId,
        createdAt: populatedActivity.createdAt
      });
    }
  } catch (error) {
    console.error('Activity creation error:', error.message);
  }
};

// CREATE TASK
exports.createTask = asyncHandler(async (req, res) => {
  const data = pickAllowed(req.body, fields);

  const task = await Task.create({
    ...data,
    createdBy: req.user._id
  });

  await createActivity(
    req,
    'created',
    `Created task: ${task.title}`,
    task._id
  );

  res.status(201).json({
    success: true,
    message: 'Task created successfully',
    data: task
  });
});

// GET TASKS
exports.getTasks = asyncHandler(async (req, res) => {
  const filter = isAdmin(req.user)
    ? {}
    : { createdBy: req.user._id };

  const tasks = await Task.find(filter)
    .sort({ createdAt: -1 })
    .populate('createdBy', 'name email role');

  res.json({
    success: true,
    count: tasks.length,
    data: tasks
  });
});

// GET SINGLE TASK
exports.getTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid task ID'
    });
  }

  const task = await Task.findOne(
    taskFilter(req.user, req.params.id)
  ).populate('createdBy', 'name email role');

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found or access denied'
    });
  }

  res.json({
    success: true,
    data: task
  });
});

// UPDATE TASK
exports.updateTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid task ID'
    });
  }

  const data = pickAllowed(req.body, fields);

  const task = await Task.findOneAndUpdate(
    taskFilter(req.user, req.params.id),
    data,
    {
      new: true,
      runValidators: true
    }
  );

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found or access denied'
    });
  }

  await createActivity(
    req,
    'updated',
    `Updated task: ${task.title}`,
    task._id
  );

  res.json({
    success: true,
    message: 'Task updated successfully',
    data: task
  });
});

// DELETE TASK
exports.deleteTask = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid task ID'
    });
  }

  const task = await Task.findOneAndDelete(
    taskFilter(req.user, req.params.id)
  );

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found or access denied'
    });
  }

  if (Array.isArray(task.attachments) && task.attachments.length > 0) {
    await Promise.all(
      task.attachments.map((att) =>
        deleteAttachmentVectors({
          taskId: task._id,
          attachmentId: att._id,
        }).catch(() => {})
      )
    );
  }

  await createActivity(
    req,
    'deleted',
    `Deleted task: ${task.title}`,
    task._id
  );

  res.json({
    success: true,
    message: 'Task deleted successfully'
  });
});

// UPLOAD TASK ATTACHMENT (Images & Vector-Indexed Documents)
exports.uploadTaskAttachment = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid task ID'
    });
  }

  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: 'Please select a file attachment'
    });
  }

  if (!hasValidAttachmentSignature(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({
      success: false,
      message: 'The uploaded file is not a valid supported image or document'
    });
  }

  const task = await Task.findOne(
    taskFilter(req.user, req.params.id)
  );

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found or access denied'
    });
  }

  if (
    !process.env.CLOUDINARY_CLOUD_NAME ||
    !process.env.CLOUDINARY_API_KEY ||
    !process.env.CLOUDINARY_API_SECRET
  ) {
    return res.status(503).json({
      success: false,
      message: 'Cloudinary is not configured'
    });
  }

  const isDoc = isDocumentMimeType(req.file.mimetype);
  const resourceType = isDoc ? 'raw' : 'image';

  const uploaded = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder: 'pulseworks/task-attachments',
      resource_type: resourceType,
      use_filename: false,
      unique_filename: true,
      overwrite: false
    }, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });

    stream.end(req.file.buffer);
  });

  const attachmentId = new mongoose.Types.ObjectId();
  const safeName = req.file.originalname
    .replace(/[\\/\0]/g, '')
    .slice(0, 255);

  let vectorStatus = 'not_applicable';
  let vectorProvider = 'none';
  let indexedChunks = 0;
  let extractedPreview = '';

  if (isDoc) {
    try {
      const extractedText = await extractTextFromBuffer(
        req.file.buffer,
        req.file.mimetype
      );
      const chunks = chunkText(extractedText);

      if (chunks.length > 0) {
        const embeddings = await generateEmbeddings(chunks);
        const indexResult = await upsertDocumentChunks({
          taskId: task._id,
          attachmentId,
          userId: req.user._id,
          fileName: safeName,
          mimeType: req.file.mimetype,
          chunks,
          embeddings,
        });

        vectorStatus = 'indexed';
        vectorProvider = indexResult.provider;
        indexedChunks = indexResult.indexedChunks;
        extractedPreview = extractedText.slice(0, 400);
      } else {
        vectorStatus = 'failed';
      }
    } catch (indexError) {
      console.error('Document vector indexing failed:', indexError.message);
      vectorStatus = 'failed';
    }
  }

  const attachment = {
    _id: attachmentId,
    url: uploaded.secure_url,
    publicId: uploaded.public_id,
    originalName: safeName,
    mimeType: req.file.mimetype,
    resourceType,
    size: req.file.size,
    vectorStatus,
    vectorProvider,
    indexedChunks,
    extractedPreview,
  };

  try {
    task.attachments.push(attachment);
    await task.save();
  } catch (error) {
    await cloudinary.uploader.destroy(
      uploaded.public_id,
      { resource_type: resourceType }
    ).catch(() => {});

    if (isDoc) {
      await deleteAttachmentVectors({
        taskId: task._id,
        attachmentId,
      }).catch(() => {});
    }

    throw error;
  }

  await createActivity(
    req,
    'updated',
    `Attached ${safeName} to task: ${task.title}`,
    task._id
  );

  res.status(201).json({
    success: true,
    message: isDoc && vectorStatus === 'indexed'
      ? `Document uploaded and indexed (${indexedChunks} chunks in ${vectorProvider})`
      : 'Task attachment uploaded successfully',
    data: {
      taskId: task._id,
      attachment: task.attachments[task.attachments.length - 1]
    }
  });
});

// DELETE TASK ATTACHMENT
exports.deleteTaskAttachment = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id) || !isValidObjectId(req.params.attachmentId)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid task or attachment ID'
    });
  }

  const task = await Task.findOne(
    taskFilter(req.user, req.params.id)
  );

  if (!task) {
    return res.status(404).json({
      success: false,
      message: 'Task not found or access denied'
    });
  }

  const attachment = task.attachments.id(req.params.attachmentId);
  if (!attachment) {
    return res.status(404).json({
      success: false,
      message: 'Attachment not found'
    });
  }

  const publicId = attachment.publicId;
  const resourceType = attachment.resourceType || 'image';
  const fileName = attachment.originalName;

  task.attachments.pull(attachment._id);
  await task.save();

  if (
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET &&
    publicId
  ) {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType }).catch(() => {});
  }

  await deleteAttachmentVectors({
    taskId: task._id,
    attachmentId: attachment._id,
  }).catch(() => {});

  await createActivity(
    req,
    'updated',
    `Removed attachment ${fileName} from task: ${task.title}`,
    task._id
  );

  res.json({
    success: true,
    message: 'Attachment deleted successfully',
    data: task,
  });
});