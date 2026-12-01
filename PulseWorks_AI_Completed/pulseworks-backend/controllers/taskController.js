const Task = require('../models/Task');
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
