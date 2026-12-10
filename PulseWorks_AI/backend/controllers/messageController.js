const Message = require('../models/Message');
const asyncHandler = require('../utils/asyncHandler');

// GET RECENT WORKSPACE CHAT MESSAGES
exports.getMessages = asyncHandler(async (req, res) => {
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 100)
    : 50;

  const messages = await Message.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('sender', 'name email role');

  res.status(200).json({
    success: true,
    count: messages.length,
    data: messages.reverse(),
  });
});

// POST A WORKSPACE CHAT MESSAGE (REST fallback alongside Socket.io)
exports.createMessage = asyncHandler(async (req, res) => {
  const content = String(req.body?.content || '').trim();

  if (!content) {
    return res.status(400).json({
      success: false,
      message: 'Message content is required',
    });
  }

  if (content.length > 1000) {
    return res.status(400).json({
      success: false,
      message: 'Message must not exceed 1000 characters',
    });
  }

  const message = await Message.create({
    sender: req.user._id,
    content,
  });

  const populatedMessage = await Message.findById(message._id)
    .populate('sender', 'name email role');

  const io = req.app.get('io');
  if (io) {
    io.to('workspace').emit('chat:message', populatedMessage);
    io.to('workspace').emit('notification:new', {
      id: populatedMessage._id,
      type: 'chat',
      title: `New message from ${req.user.name}`,
      message: content.slice(0, 120),
      sender: populatedMessage.sender,
      createdAt: populatedMessage.createdAt,
    });
  }

  res.status(201).json({
    success: true,
    data: populatedMessage,
  });
});
