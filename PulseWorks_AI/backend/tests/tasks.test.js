process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-jest-suite';

const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../models/User', () => ({
  findById: jest.fn(),
}));

jest.mock('../models/Task', () => ({
  create: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  findOneAndDelete: jest.fn(),
}));

jest.mock('../models/Activity', () => ({
  create: jest.fn(),
  findById: jest.fn(),
}));

const User = require('../models/User');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const createApp = require('../app');
const { createQuery } = require('./helpers/mockQuery');

const MEMBER_ID = '507f1f77bcf86cd799439011';
const ADMIN_ID = '507f1f77bcf86cd799439012';
const TASK_ID = '507f1f77bcf86cd799439021';

function authCookie(userId) {
  const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return `token=${token}`;
}

describe('Task CRUD Routes (/api/tasks)', () => {
  let app;
  let mockIo;

  beforeEach(() => {
    jest.clearAllMocks();
    app = createApp();
    mockIo = {
      to: jest.fn().mockReturnThis(),
      emit: jest.fn(),
    };
    app.set('io', mockIo);
  });

  it('rejects unauthenticated requests to /api/tasks', async () => {
    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(401);
  });

  it('POST /api/tasks creates a task, logs activity, and emits Socket.io events', async () => {
    User.findById.mockResolvedValueOnce({
      _id: MEMBER_ID,
      name: 'Alice',
      email: 'alice@example.com',
      role: 'member',
    });

    const createdTask = {
      _id: TASK_ID,
      title: 'Build Jest Suite',
      description: 'Write tests for Auth and CRUD',
      priority: 'High',
      status: 'In Progress',
      createdBy: MEMBER_ID,
    };
    Task.create.mockResolvedValueOnce(createdTask);

    const activityDoc = {
      _id: '507f1f77bcf86cd799439031',
      action: 'created',
      description: 'Created task: Build Jest Suite',
      taskId: TASK_ID,
      user: { _id: MEMBER_ID, name: 'Alice', email: 'alice@example.com', role: 'member' },
      createdAt: new Date().toISOString(),
    };
    Activity.create.mockResolvedValueOnce(activityDoc);
    Activity.findById.mockReturnValueOnce(createQuery(activityDoc));

    const res = await request(app)
      .post('/api/tasks')
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({
        title: ' Build Jest Suite ',
        description: 'Write tests for Auth and CRUD',
        priority: 'High',
        status: 'In Progress',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('Build Jest Suite');
    expect(Task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Build Jest Suite',
        createdBy: MEMBER_ID,
      })
    );
    expect(Activity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'created',
        taskId: TASK_ID,
      })
    );
    expect(mockIo.to).toHaveBeenCalledWith('workspace');
    expect(mockIo.emit).toHaveBeenCalledWith('activity:new', activityDoc);
    expect(mockIo.emit).toHaveBeenCalledWith(
      'notification:new',
      expect.objectContaining({ type: 'activity', action: 'created' })
    );
  });

  it('GET /api/tasks scopes tasks to createdBy for members and returns all for admins', async () => {
    User.findById.mockResolvedValueOnce({
      _id: MEMBER_ID,
      name: 'Alice',
      role: 'member',
    });
    Task.find.mockReturnValueOnce(createQuery([{ _id: TASK_ID, title: 'Member Task' }]));

    const memberRes = await request(app)
      .get('/api/tasks')
      .set('Cookie', [authCookie(MEMBER_ID)]);

    expect(memberRes.status).toBe(200);
    expect(Task.find).toHaveBeenCalledWith({ createdBy: MEMBER_ID });
    expect(memberRes.body.count).toBe(1);

    User.findById.mockResolvedValueOnce({
      _id: ADMIN_ID,
      name: 'Admin',
      role: 'admin',
    });
    Task.find.mockReturnValueOnce(
      createQuery([{ _id: TASK_ID, title: 'Member Task' }, { _id: 'task-2', title: 'Admin Task' }])
    );

    const adminRes = await request(app)
      .get('/api/tasks')
      .set('Cookie', [authCookie(ADMIN_ID)]);

    expect(adminRes.status).toBe(200);
    expect(Task.find).toHaveBeenLastCalledWith({});
    expect(adminRes.body.count).toBe(2);
  });

  it('GET /api/tasks/:id validates ObjectId and enforces ownership', async () => {
    User.findById.mockResolvedValue({
      _id: MEMBER_ID,
      name: 'Alice',
      role: 'member',
    });

    const badIdRes = await request(app)
      .get('/api/tasks/not-an-object-id')
      .set('Cookie', [authCookie(MEMBER_ID)]);
    expect(badIdRes.status).toBe(400);

    Task.findOne.mockReturnValueOnce(createQuery(null));
    const deniedRes = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Cookie', [authCookie(MEMBER_ID)]);
    expect(deniedRes.status).toBe(404);

    Task.findOne.mockReturnValueOnce(createQuery({ _id: TASK_ID, title: 'My Task' }));
    const okRes = await request(app)
      .get(`/api/tasks/${TASK_ID}`)
      .set('Cookie', [authCookie(MEMBER_ID)]);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.title).toBe('My Task');
  });

  it('PUT /api/tasks/:id updates allowed fields and emits updated activity', async () => {
    User.findById.mockResolvedValueOnce({
      _id: MEMBER_ID,
      name: 'Alice',
      role: 'member',
    });

    const updatedTask = {
      _id: TASK_ID,
      title: 'Updated Task',
      status: 'Completed',
      aiSummary: '- Completed Jest suite',
    };
    Task.findOneAndUpdate.mockResolvedValueOnce(updatedTask);
    Activity.create.mockResolvedValueOnce({ _id: 'act-2' });
    Activity.findById.mockReturnValueOnce(createQuery({ _id: 'act-2', action: 'updated' }));

    const res = await request(app)
      .put(`/api/tasks/${TASK_ID}`)
      .set('Cookie', [authCookie(MEMBER_ID)])
      .send({
        title: 'Updated Task',
        status: 'Completed',
        aiSummary: '- Completed Jest suite',
        createdBy: ADMIN_ID, // disallowed field should be stripped
      });

    expect(res.status).toBe(200);
    expect(Task.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: TASK_ID, createdBy: MEMBER_ID },
      {
        title: 'Updated Task',
        status: 'Completed',
        aiSummary: '- Completed Jest suite',
      },
      { new: true, runValidators: true }
    );
    expect(mockIo.emit).toHaveBeenCalledWith(
      'activity:new',
      expect.objectContaining({ action: 'updated' })
    );
  });

  it('DELETE /api/tasks/:id deletes owned task and emits deleted activity', async () => {
    User.findById.mockResolvedValueOnce({
      _id: MEMBER_ID,
      name: 'Alice',
      role: 'member',
    });

    Task.findOneAndDelete.mockResolvedValueOnce({
      _id: TASK_ID,
      title: 'Task To Delete',
    });
    Activity.create.mockResolvedValueOnce({ _id: 'act-3' });
    Activity.findById.mockReturnValueOnce(createQuery({ _id: 'act-3', action: 'deleted' }));

    const res = await request(app)
      .delete(`/api/tasks/${TASK_ID}`)
      .set('Cookie', [authCookie(MEMBER_ID)]);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(mockIo.emit).toHaveBeenCalledWith(
      'activity:new',
      expect.objectContaining({ action: 'deleted' })
    );
  });
});
