const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { isValidObjectId } = require('../utils/clean');

// GET ALL USERS
exports.getUsers = asyncHandler(async (req, res) => {
  const users = await User.find()
    .sort({ createdAt: -1 });

  res.json({
    success: true,
    count: users.length,
    data: users
  });
});

// GET SINGLE USER
exports.getUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID'
    });
  }

  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  res.json({
    success: true,
    data: user
  });
});

// UPDATE USER
exports.updateUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID'
    });
  }

  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  const { name, email, password, role } = req.body;

  if (name !== undefined) {
    user.name = name.trim();
  }

  if (email !== undefined) {
    user.email = email.trim().toLowerCase();
  }

  if (password !== undefined) {
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must contain at least 8 characters'
      });
    }

    user.password = password;
  }

  if (role !== undefined) {
    if (!['admin', 'member'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Role must be admin or member'
      });
    }

    if (user._id.equals(req.user._id) && role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'You cannot remove your own admin role'
      });
    }

    user.role = role;
  }

  await user.save();

  res.json({
    success: true,
    message: 'User updated successfully',
    data: user
  });
});

// DELETE USER
exports.deleteUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID'
    });
  }

  if (req.params.id === req.user._id.toString()) {
    return res.status(400).json({
      success: false,
      message: 'You cannot delete your own admin account'
    });
  }

  const user = await User.findByIdAndDelete(req.params.id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  res.json({
    success: true,
    message: 'User deleted successfully'
  });
});