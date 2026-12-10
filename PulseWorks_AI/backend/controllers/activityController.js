const Activity = require('../models/Activity');
const asyncHandler = require('../utils/asyncHandler');

// GET RECENT WORKSPACE ACTIVITIES
exports.getActivities = asyncHandler(async (req, res) => {
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 50)
    : 30;

  const activities = await Activity.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('user', 'name email role');

  res.status(200).json({
    success: true,
    count: activities.length,
    data: activities,
  });
});
