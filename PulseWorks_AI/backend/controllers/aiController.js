const axios = require('axios');
const Task = require('../models/Task');
const { isValidObjectId } = require('../utils/clean');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-4o-mini';

const isAdmin = (user) => user.role === 'admin';

const buildTaskFilter = (user, taskId) => (
  isAdmin(user) ? { _id: taskId } : { _id: taskId, createdBy: user._id }
);

async function requestSummaryFromOpenRouter(systemPrompt, userContent) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;

  if (!apiKey) {
    const error = new Error('AI service is not configured');
    error.statusCode = 503;
    throw error;
  }

  try {
    const response = await axios.post(
      OPENROUTER_URL,
      {
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
        temperature: 0.3,
        max_tokens: 300,
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 20000,
      }
    );

    const summary = response.data?.choices?.[0]?.message?.content;

    if (!summary || !summary.trim()) {
      const error = new Error('Unable to generate summary');
      error.statusCode = 502;
      throw error;
    }

    return summary.trim();
  } catch (error) {
    if (error.statusCode) throw error;

    if (error.code === 'ECONNABORTED') {
      const timeoutErr = new Error('AI service timed out. Please try again.');
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }

    if (error.response?.status === 429) {
      const rateErr = new Error('AI provider rate limit exceeded. Please try again shortly.');
      rateErr.statusCode = 429;
      throw rateErr;
    }

    const upstreamErr = new Error('AI summarization failed. Please try again.');
    upstreamErr.statusCode = 502;
    throw upstreamErr;
  }
}

const summarizeTask = async (req, res) => {
  try {
    const { text, title, taskId, save } = req.body || {};
    let taskDoc = null;
    let sourceText = typeof text === 'string' ? text.trim() : '';

    if (taskId !== undefined && taskId !== null && taskId !== '') {
      if (!isValidObjectId(String(taskId))) {
        return res.status(400).json({
          success: false,
          message: 'Invalid task ID',
        });
      }

      taskDoc = await Task.findOne(buildTaskFilter(req.user, taskId));
      if (!taskDoc) {
        return res.status(404).json({
          success: false,
          message: 'Task not found or access denied',
        });
      }

      if (!sourceText) {
        sourceText = [
          taskDoc.title ? `Title: ${taskDoc.title}` : '',
          taskDoc.description ? `Description: ${taskDoc.description}` : '',
          `Priority: ${taskDoc.priority}`,
          `Status: ${taskDoc.status}`,
        ]
          .filter(Boolean)
          .join('\n');
      }
    } else if (title && typeof title === 'string' && sourceText) {
      sourceText = `Title: ${title.trim()}\nDescription: ${sourceText}`;
    }

    if (!sourceText) {
      return res.status(400).json({
        success: false,
        message: 'Task text is required',
      });
    }

    if (sourceText.length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Task text must not exceed 5000 characters',
      });
    }

    const summary = await requestSummaryFromOpenRouter(
      'You are a task summarization assistant. Summarize the given task clearly using 2-4 short bullet points covering the main objective and key action items.',
      sourceText
    );

    if (taskDoc && save) {
      taskDoc.aiSummary = summary.slice(0, 1000);
      await taskDoc.save();
    }

    return res.status(200).json({
      success: true,
      summary,
      data: taskDoc || undefined,
    });
  } catch (error) {
    console.error('AI Summarizer Error:', error.response?.data || error.message);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'AI summarization failed. Please try again.',
    });
  }
};

const summarizeTaskById = async (req, res) => {
  req.body = {
    ...(req.body || {}),
    taskId: req.params.id,
    save: req.body?.save !== false,
  };
  return summarizeTask(req, res);
};

const summarizeWorkspaceTasks = async (req, res) => {
  try {
    const filter = isAdmin(req.user) ? {} : { createdBy: req.user._id };
    const tasks = await Task.find(filter)
      .sort({ createdAt: -1 })
      .limit(15)
      .select('title description priority status');

    if (!tasks.length) {
      return res.status(400).json({
        success: false,
        message: 'No tasks available to summarize',
      });
    }

    const digestInput = tasks
      .map(
        (task, idx) =>
          `${idx + 1}. [${task.status} | ${task.priority}] ${task.title}${task.description ? ` - ${task.description}` : ''}`
      )
      .join('\n')
      .slice(0, 5000);

    const summary = await requestSummaryFromOpenRouter(
      'You are a workspace productivity assistant. Provide a concise executive summary of these tasks using short bullet points: highlight high-priority items, current progress, and next recommended actions.',
      digestInput
    );

    return res.status(200).json({
      success: true,
      count: tasks.length,
      summary,
    });
  } catch (error) {
    console.error('AI Workspace Summary Error:', error.response?.data || error.message);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'AI summarization failed. Please try again.',
    });
  }
};

module.exports = {
  summarizeTask,
  summarizeTaskById,
  summarizeWorkspaceTasks,
};
