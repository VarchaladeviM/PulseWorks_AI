process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-jest-suite';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

jest.mock('../models/User', () => ({
  findOne: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
}));

const User = require('../models/User');
const createApp = require('../app');
const { createQuery } = require('./helpers/mockQuery');

const app = createApp();

describe('Auth Routes (/api/auth)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/auth/register', () => {
    it('returns 400 when required fields are missing', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'alice@example.com' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('returns 400 when password is shorter than 8 characters', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Alice', email: 'alice@example.com', password: 'short' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/8 characters/i);
    });

    it('returns 409 when email is already registered', async () => {
      User.findOne.mockResolvedValueOnce({ _id: 'user-1', email: 'alice@example.com' });

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Alice',
          email: 'Alice@example.com',
          password: 'Password123!',
        });

      expect(res.status).toBe(409);
      expect(User.findOne).toHaveBeenCalledWith({ email: 'alice@example.com' });
    });

    it('registers a member, ignores injected role, and sets HttpOnly cookie', async () => {
      User.findOne.mockResolvedValueOnce(null);
      const createdUser = {
        _id: '507f1f77bcf86cd799439011',
        name: 'Alice',
        email: 'alice@example.com',
        role: 'member',
      };
      User.create.mockResolvedValueOnce(createdUser);

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: ' Alice ',
          email: 'Alice@Example.com',
          password: 'Password123!',
          role: 'admin',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('member');
      expect(User.create).toHaveBeenCalledWith({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
        role: 'member',
      });

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies[0]).toMatch(/token=/);
      expect(cookies[0]).toMatch(/HttpOnly/i);
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns 400 when email or password is missing', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com' });

      expect(res.status).toBe(400);
    });

    it('returns 401 when user does not exist or password mismatches', async () => {
      User.findOne.mockReturnValueOnce(createQuery(null));

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'Password123!' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('logs in valid user and sets auth cookie', async () => {
      const hashedPassword = await bcrypt.hash('Password123!', 4);
      const userRecord = {
        _id: '507f1f77bcf86cd799439011',
        name: 'Alice',
        email: 'alice@example.com',
        password: hashedPassword,
        role: 'member',
      };
      User.findOne.mockReturnValueOnce(createQuery(userRecord));

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'Password123!' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.headers['set-cookie'][0]).toMatch(/token=/);
    });
  });

  describe('GET /api/auth/me & POST /api/auth/logout', () => {
    it('rejects unauthenticated access to /api/auth/me', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('rejects invalid token cookie', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', ['token=invalid.jwt.token']);

      expect(res.status).toBe(401);
    });

    it('returns authenticated user for valid JWT cookie', async () => {
      const userId = '507f1f77bcf86cd799439011';
      const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
      User.findById.mockResolvedValueOnce({
        _id: userId,
        name: 'Alice',
        email: 'alice@example.com',
        role: 'member',
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [`token=${token}`]);

      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe('alice@example.com');
    });

    it('clears token cookie on logout', async () => {
      const res = await request(app).post('/api/auth/logout');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.headers['set-cookie'][0]).toMatch(/token=;/);
    });
  });
});
