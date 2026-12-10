const express = require('express');
const { rateLimit } = require('express-rate-limit');

const protect = require('../middleware/authMiddleware');
const {
  summarizeTask,
  summarizeTaskById,
  summarizeWorkspaceTasks,
} = require('../controllers/aiController');

const router = express.Router();

const createAiLimiter = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number.parseInt(process.env.AI_RATE_LIMIT_MAX, 10) || 5,
    message: {
      success: false,
      message: 'Too many AI requests. Please try again later.',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });

const aiLimiter = createAiLimiter();

router.use(protect);
router.use(aiLimiter);

router.post('/summarize', summarizeTask);
router.post('/summarize-task/:id', summarizeTaskById);
router.post('/summarize-workspace', summarizeWorkspaceTasks);

module.exports = router;
module.exports.createAiLimiter = createAiLimiter;
