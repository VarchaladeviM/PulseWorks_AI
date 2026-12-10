const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const User = require('../models/User');
const Message = require('../models/Message');

function extractTokenFromHandshake(handshake) {
  const cookies = handshake.headers?.cookie || '';
  const tokenCookie = cookies
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith('token='));

  if (tokenCookie) {
    return decodeURIComponent(tokenCookie.substring(6));
  }

  if (typeof handshake.auth?.token === 'string' && handshake.auth.token.trim()) {
    return handshake.auth.token.trim();
  }

  return null;
}

function initializeSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
      credentials: true,
    },
  });

  const onlineUsers = new Map();

  const emitOnlineUsers = () => {
    const users = Array.from(onlineUsers.values()).map(
      ({ _id, name, email, role }) => ({ _id, name, email, role })
    );
    io.to('workspace').emit('workspace:users', users);
  };

  // Authenticate using the existing HttpOnly JWT cookie (or handshake auth token)
  io.use(async (socket, next) => {
    try {
      const token = extractTokenFromHandshake(socket.handshake);

      if (!token) {
        return next(new Error('Authentication required'));
      }

      if (!process.env.JWT_SECRET) {
        return next(new Error('Authentication configuration missing'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id || decoded.userId);

      if (!user) {
        return next(new Error('User not found'));
      }

      socket.user = user;
      return next();
    } catch (error) {
      return next(new Error('Invalid authentication'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    socket.join('workspace');
    socket.join(`user:${userId}`);

    const existing = onlineUsers.get(userId);
    if (existing) {
      existing.connections += 1;
    } else {
      onlineUsers.set(userId, {
        _id: socket.user._id,
        name: socket.user.name,
        email: socket.user.email,
        role: socket.user.role,
        connections: 1,
      });
    }

    emitOnlineUsers();

    socket.on('chat:send', async (data) => {
      try {
        const content = String(data?.content || '').trim();

        if (!content) {
          return socket.emit('chat:error', {
            message: 'Message cannot be empty',
          });
        }

        if (content.length > 1000) {
          return socket.emit('chat:error', {
            message: 'Message must not exceed 1000 characters',
          });
        }

        const message = await Message.create({
          sender: socket.user._id,
          content,
        });

        const populatedMessage = await Message.findById(message._id)
          .populate('sender', 'name email role');

        io.to('workspace').emit('chat:message', populatedMessage);
        socket.to('workspace').emit('notification:new', {
          id: populatedMessage._id,
          type: 'chat',
          title: `New message from ${socket.user.name}`,
          message: content.slice(0, 120),
          sender: populatedMessage.sender,
          createdAt: populatedMessage.createdAt,
        });
      } catch (error) {
        console.error('Chat error:', error.message);
        socket.emit('chat:error', {
          message: 'Unable to send message',
        });
      }
    });

    socket.on('disconnect', () => {
      const current = onlineUsers.get(userId);
      if (current) {
        current.connections -= 1;
        if (current.connections <= 0) {
          onlineUsers.delete(userId);
        }
      }
      emitOnlineUsers();
    });
  });

  return io;
}

module.exports = initializeSocket;
