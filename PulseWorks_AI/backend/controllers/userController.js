const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { pickAllowed, isValidObjectId } = require('../utils/clean');

exports.createUser = asyncHandler(async (req, res) => {
  const data = pickAllowed(req.body, ['name', 'email', 'password']);
  const user = await User.create(data);
  res.status(201).json({ success: true, data: user });
});

exports.getUsers = asyncHandler(async (req, res) => {
  const users = await User.find().sort({ createdAt: -1 });
  res.json({ success: true, count: users.length, data: users });
});

exports.getUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid user ID' });
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.json({ success: true, data: user });
});

exports.updateUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid user ID' });
  const data = pickAllowed(req.body, ['name', 'email', 'password']);
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  Object.assign(user, data);
  await user.save();
  res.json({ success: true, data: user });
});

exports.deleteUser = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid user ID' });
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.json({ success: true, message: 'User deleted successfully' });
});
