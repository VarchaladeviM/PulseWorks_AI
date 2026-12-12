const axios = require('axios');
const Task = require('../models/Task');
const DocumentChunk = require('../models/DocumentChunk');
const { isValidObjectId } = require('../utils/clean');
const { generateEmbedding } = require('../services/embeddingService');
const {
  getVectorProvider,
  querySimilarChunks,
} = require('../services/vectorStore');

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

const validateDocumentQueryScope = async (req, taskId, attachmentId) => {
  if (taskId !== undefined && taskId !== null && taskId !== '') {
    if (!isValidObjectId(String(taskId))) {
      const error = new Error('Invalid task ID');
      error.statusCode = 400;
      throw error;
    }

    const task = await Task.findOne(buildTaskFilter(req.user, taskId));
    if (!task) {
      const error = new Error('Task not found or access denied');
      error.statusCode = 404;
      throw error;
    }
  }

  if (attachmentId !== undefined && attachmentId !== null && attachmentId !== '') {
    if (!isValidObjectId(String(attachmentId))) {
      const error = new Error('Invalid attachment ID');
      error.statusCode = 400;
      throw error;
    }
  }
};

const searchDocuments = async (req, res) => {
  try {
    const { query, taskId, attachmentId, topK } = req.body || {};
    const trimmedQuery = typeof query === 'string' ? query.trim() : '';

    if (!trimmedQuery) {
      return res.status(400).json({
        success: false,
        message: 'Search query is required',
      });
    }

    if (trimmedQuery.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Search query must not exceed 1000 characters',
      });
    }

    await validateDocumentQueryScope(req, taskId, attachmentId);

    const k = Math.min(Math.max(Number.parseInt(topK, 10) || 5, 1), 10);
    const queryEmbedding = await generateEmbedding(trimmedQuery);
    const matches = await querySimilarChunks({
      queryEmbedding,
      user: req.user,
      taskId: taskId || undefined,
      attachmentId: attachmentId || undefined,
      topK: k,
    });

    return res.status(200).json({
      success: true,
      provider: getVectorProvider(),
      count: matches.length,
      matches,
    });
  } catch (error) {
    console.error('Document Search Error:', error.message);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Document search failed. Please try again.',
    });
  }
};

const askDocuments = async (req, res) => {
  try {
    const { question, taskId, attachmentId, topK } = req.body || {};
    const trimmedQuestion = typeof question === 'string' ? question.trim() : '';

    if (!trimmedQuestion) {
      return res.status(400).json({
        success: false,
        message: 'Question is required',
      });
    }

    if (trimmedQuestion.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Question must not exceed 1000 characters',
      });
    }

    await validateDocumentQueryScope(req, taskId, attachmentId);

    const k = Math.min(Math.max(Number.parseInt(topK, 10) || 5, 1), 10);
    const queryEmbedding = await generateEmbedding(trimmedQuestion);
    const matches = await querySimilarChunks({
      queryEmbedding,
      user: req.user,
      taskId: taskId || undefined,
      attachmentId: attachmentId || undefined,
      topK: k,
    });

    const provider = getVectorProvider();

    if (!matches.length) {
      return res.status(200).json({
        success: true,
        provider,
        answer:
          'No indexed document content matched your selection. Upload a PDF, TXT, MD, CSV, or JSON attachment to a task first.',
        citations: [],
      });
    }

    const contextBlock = matches
      .map(
        (match, index) =>
          `[Source ${index + 1}: ${match.fileName} | chunk #${match.chunkIndex + 1} | score ${match.score}]\n${match.content}`
      )
      .join('\n\n')
      .slice(0, 6000);

    const answer = await requestSummaryFromOpenRouter(
      'You are PulseWorks Document Q&A assistant. Answer the user question using ONLY the provided attachment document excerpts. Cite sources inline like [Source 1]. If the excerpts do not contain enough information, clearly state what is missing.',
      `Document Excerpts:\n${contextBlock}\n\nQuestion: ${trimmedQuestion}`
    );

    const citations = matches.map((match, index) => ({
      sourceNumber: index + 1,
      vectorId: match.vectorId,
      taskId: match.taskId,
      attachmentId: match.attachmentId,
      fileName: match.fileName,
      chunkIndex: match.chunkIndex,
      score: match.score,
      excerpt: match.content.slice(0, 260),
    }));

    return res.status(200).json({
      success: true,
      provider,
      answer,
      citations,
    });
  } catch (error) {
    console.error('Ask Documents Error:', error.response?.data || error.message);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Unable to answer question from documents.',
    });
  }
};

const getVectorStatus = async (req, res) => {
  try {
    const filter = isAdmin(req.user) ? {} : { createdBy: req.user._id };
    const totalChunks = await DocumentChunk.countDocuments(filter);

    return res.status(200).json({
      success: true,
      provider: getVectorProvider(),
      totalChunks,
    });
  } catch (error) {
    console.error('Vector Status Error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve vector database status',
    });
  }
};

module.exports = {
  summarizeTask,
  summarizeTaskById,
  summarizeWorkspaceTasks,
  searchDocuments,
  askDocuments,
  getVectorStatus,
};
