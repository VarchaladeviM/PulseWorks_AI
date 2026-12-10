process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-jest-suite';
process.env.AI_RATE_LIMIT_MAX = '20';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const axios = require('axios');

jest.mock('axios');
jest.mock('../models/User', () => ({
  findById: jest.fn(),
}));
jest.mock('../models/Task', () => ({
  findOne: jest.fn(),
  find: jest.fn(),
}));

const User = require('../models/User');
const Task = require('../models/Task');
const createApp = require('../app');
const { createQuery } = require('./helpers/mockQuery');

const MEMBER_ID = '507f1f77bcf86cd799439011';
const TASK_ID = '507f1f77bcf86cd799439021';

function authCookie(userId) {
  const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return `token=${token}`;
}

describe('AI Task Auto-Summarizer Proxy Routes (/api/ai)', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
    process.env.OPENROUTER_MODEL = 'openai/gpt-4o-mini';
    User.findById.mockResolvedValue({
      _id: MEMBER_ID,
      name: 'Alice',
      role: 'member',
    });
    app = createApp();
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app)
      .post('/api/ai/summarize')
      .send({ text: 'Prepare quarterly product roadmap' });

    expect(res.status).toBe(401);
  });

  it('returns 400 when text is empty or exceeds 5000 chars', async () => {
    const emptyRes = await request(app)
      .post('/api/ai/summarize')
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({ text: '   ' });
    expect(emptyRes.status).toBe(400);

    const longRes = await request(app)
      .post('/api/ai/summarize')
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({ text: 'a'.repeat(5001) });
    expect(longRes.status).toBe(400);
  });

  it('returns 503 when OPENROUTER_API_KEY is not configured', async () => {
    delete process.env.OPENROUTER_API_KEY;

    const res = await request(app)
      .post('/api/ai/summarize')
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({ text: 'Audit dependencies and patch critical vulnerabilities' });

    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/not configured/i);
  });

  it('proxies summarization request to OpenRouter and returns summary', async () => {
    axios.post.mockResolvedValueOnce({
      data: {
        choices: [
          {
            message: {
              content: '- Objective: Audit backend dependencies\n- Action: Run npm audit fix',
            },
          },
        ],
      },
    });

    const res = await request(app)
      .post('/api/ai/summarize')
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({
        title: 'Security Audit',
        text: 'Run npm audit in both backend and frontend and fix vulnerabilities.',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.summary).toContain('Audit backend dependencies');
    expect(axios.post).toHaveBeenCalledWith(
      'https://openrouter.ai/api/v1/chat/completions',
      expect.objectContaining({
        model: 'openai/gpt-4o-mini',
      }),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-openrouter-key',
        }),
      })
    );
  });

  it('POST /api/ai/summarize-task/:id summarizes and saves aiSummary on task', async () => {
    const taskDoc = {
      _id: TASK_ID,
      title: 'Socket.io Chat',
      description: 'Add authenticated workspace chat and live notifications.',
      priority: 'High',
      status: 'In Progress',
      aiSummary: '',
      save: jest.fn().mockResolvedValueOnce(true),
    };
    Task.findOne.mockReturnValueOnce(createQuery(taskDoc));
    axios.post.mockResolvedValueOnce({
      data: {
        choices: [{ message: { content: '- Build Socket.io authenticated chat' } }],
      },
    });

    const res = await request(app)
      .post(`/api/ai/summarize-task/${TASK_ID}`)
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({ save: true });

    expect(res.status).toBe(200);
    expect(res.body.summary).toBe('- Build Socket.io authenticated chat');
    expect(taskDoc.aiSummary).toBe('- Build Socket.io authenticated chat');
    expect(taskDoc.save).toHaveBeenCalled();
  });

  it('POST /api/ai/summarize-workspace summarizes active workspace tasks', async () => {
    Task.find.mockReturnValueOnce(
      createQuery([
        { title: 'Task 1', description: 'Fix bugs', priority: 'High', status: 'Pending' },
      ])
    );
    axios.post.mockResolvedValueOnce({
      data: {
        choices: [{ message: { content: '- High priority: Fix bugs (Pending)' } }],
      },
    });

    const res = await request(app)
      .post('/api/ai/summarize-workspace')
      .set('Cookie', [authCookie(MEMBER_ID)]);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.summary).toContain('Fix bugs');
  });

  it('enforces rate limiting (429) on /api/ai routes', async () => {
    jest.resetModules();
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-jwt-secret-key-for-jest-suite';
    process.env.AI_RATE_LIMIT_MAX = '2';
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key';

    const freshAxios = require('axios');
    freshAxios.post = jest.fn().mockResolvedValue({
      data: { choices: [{ message: { content: '- Bullet summary' } }] },
    });
    const freshUser = require('../models/User');
    freshUser.findById.mockResolvedValue({
      _id: MEMBER_ID,
      name: 'Alice',
      role: 'member',
    });

    const freshCreateApp = require('../app');
    const limitedApp = freshCreateApp();
    const cookie = authCookie(MEMBER_ID);

    const r1 = await request(limitedApp)
      .post('/api/ai/summarize')
      .set('Cookie', [cookie])
      .send({ text: 'First task summary request' });
    const r2 = await request(limitedApp)
      .post('/api/ai/summarize')
      .set('Cookie', [cookie])
      .send({ text: 'Second task summary request' });
    const r3 = await request(limitedApp)
      .post('/api/ai/summarize')
      .set('Cookie', [cookie])
      .send({ text: 'Third task summary request should be rate limited' });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.message).toMatch(/Too many AI requests/i);
  });
});
