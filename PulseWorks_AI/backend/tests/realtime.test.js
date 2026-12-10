process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-jest-suite';

const http = require('http');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { io: Client } = require('socket.io-client');

jest.mock('../models/User', () => ({
  findById: jest.fn(),
}));
jest.mock('../models/Activity', () => ({
  find: jest.fn(),
}));
jest.mock('../models/Message', () => ({
  find: jest.fn(),
  create: jest.fn(),
  findById: jest.fn(),
}));

const User = require('../models/User');
const Activity = require('../models/Activity');
const Message = require('../models/Message');
const createApp = require('../app');
const initializeSocket = require('../socket/socket');
const { createQuery } = require('./helpers/mockQuery');

const USER_1 = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Alice',
  email: 'alice@example.com',
  role: 'member',
};

function authToken(userId) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

describe('Activity Feed, Messages & Authenticated Socket.io', () => {
  let app;
  let server;
  let io;
  let baseUrl;

  beforeAll((done) => {
    app = createApp();
    server = http.createServer(app);
    io = initializeSocket(server);
    app.set('io', io);
    server.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://localhost:${port}`;
      done();
    });
  });

  afterAll((done) => {
    io.close();
    server.close(done);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('GET /api/activities requires authentication and returns latest activities', async () => {
    const unauth = await request(app).get('/api/activities');
    expect(unauth.status).toBe(401);

    User.findById.mockResolvedValueOnce(USER_1);
    Activity.find.mockReturnValueOnce(
      createQuery([
        { _id: 'act-1', action: 'created', description: 'Created task: Demo', user: USER_1 },
      ])
    );

    const res = await request(app)
      .get('/api/activities')
      .set('Cookie', [`token=${authToken(USER_1._id)}`]);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data[0].action).toBe('created');
  });

  it('GET & POST /api/messages work for authenticated users', async () => {
    User.findById.mockResolvedValue(USER_1);
    Message.find.mockReturnValueOnce(
      createQuery([
        { _id: 'msg-2', content: 'Second', sender: USER_1 },
        { _id: 'msg-1', content: 'First', sender: USER_1 },
      ])
    );

    const listRes = await request(app)
      .get('/api/messages')
      .set('Cookie', [`token=${authToken(USER_1._id)}`]);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.map((m) => m.content)).toEqual(['First', 'Second']);

    const savedMsg = {
      _id: 'msg-3',
      content: 'Hello workspace!',
      sender: USER_1,
      createdAt: new Date().toISOString(),
    };
    Message.create.mockResolvedValueOnce(savedMsg);
    Message.findById.mockReturnValueOnce(createQuery(savedMsg));

    const createRes = await request(app)
      .post('/api/messages')
      .set('Cookie', [`token=${authToken(USER_1._id)}`])
      .send({ content: 'Hello workspace!' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.content).toBe('Hello workspace!');
  });

  it('Socket.io rejects unauthenticated connections', (done) => {
    const client = new Client(baseUrl, {
      transports: ['websocket'],
      autoConnect: true,
    });

    client.on('connect_error', (err) => {
      expect(err.message).toMatch(/Authentication required/i);
      client.close();
      done();
    });
  });

  it('Socket.io accepts authenticated cookie, broadcasts chat:message and notification:new', (done) => {
    const token = authToken(USER_1._id);
    const USER_2 = {
      _id: '507f1f77bcf86cd799439012',
      name: 'Bob',
      email: 'bob@example.com',
      role: 'member',
    };
    const token2 = authToken(USER_2._id);

    User.findById.mockImplementation(async (id) => {
      if (id === USER_1._id) return USER_1;
      if (id === USER_2._id) return USER_2;
      return null;
    });

    const msgDoc = {
      _id: '507f1f77bcf86cd799439099',
      content: 'Live Socket.io ping',
      sender: USER_1,
      createdAt: new Date().toISOString(),
    };
    Message.create.mockResolvedValueOnce(msgDoc);
    Message.findById.mockReturnValueOnce(createQuery(msgDoc));

    const client1 = new Client(baseUrl, {
      extraHeaders: { Cookie: `token=${token}` },
    });
    const client2 = new Client(baseUrl, {
      extraHeaders: { Cookie: `token=${token2}` },
    });

    let gotMessage = false;
    let gotNotification = false;

    const maybeFinish = () => {
      if (gotMessage && gotNotification) {
        client1.close();
        client2.close();
        done();
      }
    };

    client2.on('chat:message', (payload) => {
      expect(payload.content).toBe('Live Socket.io ping');
      gotMessage = true;
      maybeFinish();
    });

    client2.on('notification:new', (notif) => {
      expect(notif.type).toBe('chat');
      expect(notif.title).toContain('Alice');
      gotNotification = true;
      maybeFinish();
    });

    let connectedCount = 0;
    const onConnect = () => {
      connectedCount += 1;
      if (connectedCount === 2) {
        client1.emit('chat:send', { content: 'Live Socket.io ping' });
      }
    };

    client1.on('connect', onConnect);
    client2.on('connect', onConnect);
  });
});
