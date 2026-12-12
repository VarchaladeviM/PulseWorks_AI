process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-jest-suite';
process.env.AI_RATE_LIMIT_MAX = '30';
process.env.EMBEDDING_PROVIDER = 'local';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const mockPineconeIndex = {
  upsert: jest.fn().mockResolvedValue(undefined),
  query: jest.fn().mockResolvedValue({ matches: [] }),
  deleteMany: jest.fn().mockResolvedValue(undefined),
};
const mockPineconeFactory = jest.fn(() => ({
  index: jest.fn(() => mockPineconeIndex),
}));

jest.mock('@pinecone-database/pinecone', () => ({
  Pinecone: jest.fn((...args) => mockPineconeFactory(...args)),
}));

jest.mock('axios');

jest.mock('../config/cloudinary', () => ({
  uploader: {
    upload_stream: jest.fn(),
    destroy: jest.fn().mockResolvedValue({ result: 'ok' }),
  },
}));

jest.mock('../models/User', () => ({
  findById: jest.fn(),
}));

jest.mock('../models/Task', () => ({
  findOne: jest.fn(),
  find: jest.fn(),
}));

jest.mock('../models/Activity', () => ({
  create: jest.fn(),
  findById: jest.fn(),
}));

jest.mock('../models/DocumentChunk', () => ({
  deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
  insertMany: jest.fn().mockResolvedValue([]),
  find: jest.fn(),
  aggregate: jest.fn(),
  countDocuments: jest.fn().mockResolvedValue(0),
}));

const cloudinary = require('../config/cloudinary');
const User = require('../models/User');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const DocumentChunk = require('../models/DocumentChunk');
const createApp = require('../app');
const { createQuery } = require('./helpers/mockQuery');
const {
  extractTextFromBuffer,
  chunkText,
  isDocumentMimeType,
} = require('../services/documentParser');
const {
  createLocalEmbedding,
  cosineSimilarity,
} = require('../services/embeddingService');
const {
  getVectorProvider,
  upsertDocumentChunks,
  querySimilarChunks,
  deleteAttachmentVectors,
} = require('../services/vectorStore');

const MEMBER_ID = '507f1f77bcf86cd799439011';
const TASK_ID = '507f1f77bcf86cd799439021';
const ATTACHMENT_ID = '507f1f77bcf86cd799439041';

function authCookie(userId) {
  const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return `token=${token}`;
}

describe('Attachment Documents RAG (Pinecone / Mongo Vector DB)', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.VECTOR_DB_PROVIDER;
    delete process.env.PINECONE_API_KEY;
    delete process.env.PINECONE_INDEX;
    delete process.env.PINECONE_HOST;
    delete process.env.MONGO_VECTOR_SEARCH_INDEX;
    process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
    process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
    process.env.CLOUDINARY_API_KEY = 'demo-key';
    process.env.CLOUDINARY_API_SECRET = 'demo-secret';

    User.findById.mockResolvedValue({
      _id: MEMBER_ID,
      name: 'Alice',
      email: 'alice@example.com',
      role: 'member',
    });

    app = createApp();
  });

  describe('Document parsing & local vector embeddings', () => {
    it('identifies supported document MIME types and extracts/chunks text', async () => {
      expect(isDocumentMimeType('application/pdf')).toBe(true);
      expect(isDocumentMimeType('text/markdown')).toBe(true);
      expect(isDocumentMimeType('image/png')).toBe(false);

      const jsonText = await extractTextFromBuffer(
        Buffer.from(JSON.stringify({ project: 'PulseWorks', deadline: '2026-12-31' })),
        'application/json'
      );
      expect(jsonText).toContain('"project": "PulseWorks"');

      const longText = Array.from({ length: 20 }, (_, i) => `Sentence ${i + 1} about vector search.`).join(' ');
      const chunks = chunkText(longText, { chunkSize: 180, overlap: 40 });
      expect(chunks.length).toBeGreaterThan(2);
    });

    it('produces normalized embeddings with higher similarity for related topics', () => {
      const q = createLocalEmbedding('database backup retention policy');
      const relevant = createLocalEmbedding('Our database backup retention policy keeps snapshots for 30 days.');
      const unrelated = createLocalEmbedding('Frontend button color palette and typography');

      expect(q.length).toBe(384);
      expect(cosineSimilarity(q, relevant)).toBeGreaterThan(cosineSimilarity(q, unrelated));
    });
  });

  describe('VectorStore (Mongo Vector DB & Pinecone)', () => {
    it('stores and ranks chunks using MongoDB cosine similarity by default', async () => {
      expect(getVectorProvider()).toBe('mongodb');

      const doc1Vec = createLocalEmbedding('Deployment checklist requires running Jest tests before merge.');
      const doc2Vec = createLocalEmbedding('Lunch menu includes pasta and salad.');
      const queryVec = createLocalEmbedding('What does deployment checklist require?');

      await upsertDocumentChunks({
        taskId: TASK_ID,
        attachmentId: ATTACHMENT_ID,
        userId: MEMBER_ID,
        fileName: 'runbook.md',
        mimeType: 'text/markdown',
        chunks: [
          'Deployment checklist requires running Jest tests before merge.',
          'Lunch menu includes pasta and salad.',
        ],
        embeddings: [doc1Vec, doc2Vec],
      });

      expect(DocumentChunk.deleteMany).toHaveBeenCalledWith({
        taskId: TASK_ID,
        attachmentId: ATTACHMENT_ID,
      });
      expect(DocumentChunk.insertMany).toHaveBeenCalledTimes(1);

      DocumentChunk.find.mockReturnValueOnce(
        createQuery([
          {
            vectorId: `${TASK_ID}:${ATTACHMENT_ID}:0`,
            taskId: TASK_ID,
            attachmentId: ATTACHMENT_ID,
            fileName: 'runbook.md',
            mimeType: 'text/markdown',
            chunkIndex: 0,
            content: 'Deployment checklist requires running Jest tests before merge.',
            embedding: doc1Vec,
          },
          {
            vectorId: `${TASK_ID}:${ATTACHMENT_ID}:1`,
            taskId: TASK_ID,
            attachmentId: ATTACHMENT_ID,
            fileName: 'runbook.md',
            mimeType: 'text/markdown',
            chunkIndex: 1,
            content: 'Lunch menu includes pasta and salad.',
            embedding: doc2Vec,
          },
        ])
      );

      const matches = await querySimilarChunks({
        queryEmbedding: queryVec,
        user: { _id: MEMBER_ID, role: 'member' },
        taskId: TASK_ID,
        topK: 2,
      });

      expect(matches).toHaveLength(2);
      expect(matches[0].provider).toBe('mongodb');
      expect(matches[0].content).toContain('Deployment checklist');
      expect(matches[0].score).toBeGreaterThan(matches[1].score);
    });

    it('upserts, queries, and deletes vectors via Pinecone when configured', async () => {
      process.env.VECTOR_DB_PROVIDER = 'pinecone';
      process.env.PINECONE_API_KEY = 'pc-test-key';
      process.env.PINECONE_INDEX = 'pulseworks-docs';

      expect(getVectorProvider()).toBe('pinecone');

      const vec = createLocalEmbedding('Quarterly OKRs focus on latency.');
      await upsertDocumentChunks({
        taskId: TASK_ID,
        attachmentId: ATTACHMENT_ID,
        userId: MEMBER_ID,
        fileName: 'okrs.txt',
        mimeType: 'text/plain',
        chunks: ['Quarterly OKRs focus on latency.'],
        embeddings: [vec],
      });

      expect(mockPineconeIndex.upsert).toHaveBeenCalledWith({
        records: [
          expect.objectContaining({
            id: `${TASK_ID}:${ATTACHMENT_ID}:0`,
            values: vec,
            metadata: expect.objectContaining({
              taskId: TASK_ID,
              attachmentId: ATTACHMENT_ID,
              createdBy: MEMBER_ID,
              fileName: 'okrs.txt',
            }),
          }),
        ],
      });

      mockPineconeIndex.query.mockResolvedValueOnce({
        matches: [
          {
            id: `${TASK_ID}:${ATTACHMENT_ID}:0`,
            score: 0.9123,
            metadata: {
              taskId: TASK_ID,
              attachmentId: ATTACHMENT_ID,
              fileName: 'okrs.txt',
              mimeType: 'text/plain',
              chunkIndex: 0,
              content: 'Quarterly OKRs focus on latency.',
            },
          },
        ],
      });

      const matches = await querySimilarChunks({
        queryEmbedding: vec,
        user: { _id: MEMBER_ID, role: 'member' },
        taskId: TASK_ID,
        topK: 3,
      });

      expect(mockPineconeIndex.query).toHaveBeenCalledWith(
        expect.objectContaining({
          topK: 3,
          includeMetadata: true,
          filter: {
            createdBy: { $eq: MEMBER_ID },
            taskId: { $eq: TASK_ID },
          },
        })
      );
      expect(matches[0].provider).toBe('pinecone');
      expect(matches[0].score).toBe(0.9123);

      await deleteAttachmentVectors({ taskId: TASK_ID, attachmentId: ATTACHMENT_ID });
      expect(mockPineconeIndex.deleteMany).toHaveBeenCalledWith({
        filter: { attachmentId: { $eq: ATTACHMENT_ID } },
      });
    });
  });

  describe('Document Attachment Upload & RAG Q&A HTTP Routes', () => {
    it('POST /api/tasks/:id/attachments uploads and vector-indexes a markdown document', async () => {
      const taskDoc = {
        _id: TASK_ID,
        title: 'Architecture Review',
        attachments: [],
        save: jest.fn().mockResolvedValueOnce(true),
      };
      Task.findOne.mockResolvedValueOnce(taskDoc);
      Activity.create.mockResolvedValueOnce({ _id: 'act-doc-1' });
      Activity.findById.mockReturnValueOnce(createQuery({ _id: 'act-doc-1', action: 'updated' }));

      cloudinary.uploader.upload_stream.mockImplementation((_opts, cb) => ({
        end: () =>
          cb(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/spec.md',
            public_id: 'pulseworks/task-attachments/spec_123',
          }),
      }));

      const res = await request(app)
        .post(`/api/tasks/${TASK_ID}/attachments`)
        .set('Cookie', [authCookie(MEMBER_ID)])
        .attach(
          'attachment',
          Buffer.from('# Release Spec\nAll API endpoints require JWT authentication and rate limiting.'),
          { filename: 'spec.md', contentType: 'text/markdown' }
        );

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.attachment.vectorStatus).toBe('indexed');
      expect(res.body.data.attachment.vectorProvider).toBe('mongodb');
      expect(res.body.data.attachment.indexedChunks).toBe(1);
      expect(DocumentChunk.insertMany).toHaveBeenCalledTimes(1);
    });

    it('DELETE /api/tasks/:id/attachments/:attachmentId removes Cloudinary file and vectors', async () => {
      const pullMock = jest.fn();
      const taskDoc = {
        _id: TASK_ID,
        title: 'Architecture Review',
        attachments: {
          id: jest.fn(() => ({
            _id: ATTACHMENT_ID,
            publicId: 'pulseworks/task-attachments/spec_123',
            resourceType: 'raw',
            originalName: 'spec.md',
          })),
          pull: pullMock,
        },
        save: jest.fn().mockResolvedValueOnce(true),
      };
      Task.findOne.mockResolvedValueOnce(taskDoc);
      Activity.create.mockResolvedValueOnce({ _id: 'act-doc-2' });
      Activity.findById.mockReturnValueOnce(createQuery({ _id: 'act-doc-2', action: 'updated' }));

      const res = await request(app)
        .delete(`/api/tasks/${TASK_ID}/attachments/${ATTACHMENT_ID}`)
        .set('Cookie', [authCookie(MEMBER_ID)]);

      expect(res.status).toBe(200);
      expect(pullMock).toHaveBeenCalledWith(ATTACHMENT_ID);
      expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(
        'pulseworks/task-attachments/spec_123',
        { resource_type: 'raw' }
      );
      expect(DocumentChunk.deleteMany).toHaveBeenCalledWith({
        taskId: TASK_ID,
        attachmentId: ATTACHMENT_ID,
      });
    });

    it('POST /api/ai/ask-documents retrieves matching chunks and returns cited LLM answer', async () => {
      Task.findOne.mockResolvedValueOnce({ _id: TASK_ID, createdBy: MEMBER_ID });

      const chunkVec = createLocalEmbedding('Release deadline is December 20 and requires security audit.');
      DocumentChunk.find.mockReturnValueOnce(
        createQuery([
          {
            vectorId: `${TASK_ID}:${ATTACHMENT_ID}:0`,
            taskId: TASK_ID,
            attachmentId: ATTACHMENT_ID,
            fileName: 'release-plan.md',
            mimeType: 'text/markdown',
            chunkIndex: 0,
            content: 'Release deadline is December 20 and requires security audit.',
            embedding: chunkVec,
          },
        ])
      );

      axios.post.mockResolvedValueOnce({
        data: {
          choices: [
            {
              message: {
                content: 'The release deadline is December 20 and requires a security audit [Source 1].',
              },
            },
          ],
        },
      });

      const res = await request(app)
        .post('/api/ai/ask-documents')
        .set('Cookie', [authCookie(MEMBER_ID)])
        .send({
          question: 'When is the release deadline?',
          taskId: TASK_ID,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.provider).toBe('mongodb');
      expect(res.body.answer).toContain('December 20');
      expect(res.body.citations).toHaveLength(1);
      expect(res.body.citations[0].fileName).toBe('release-plan.md');
    });

    it('POST /api/ai/search-documents and GET /api/ai/vector-status work for authenticated users', async () => {
      DocumentChunk.countDocuments.mockResolvedValueOnce(4);

      const statusRes = await request(app)
        .get('/api/ai/vector-status')
        .set('Cookie', [authCookie(MEMBER_ID)]);

      expect(statusRes.status).toBe(200);
      expect(statusRes.body.provider).toBe('mongodb');
      expect(statusRes.body.totalChunks).toBe(4);

      const chunkVec = createLocalEmbedding('OAuth token rotation interval is 15 minutes.');
      DocumentChunk.find.mockReturnValueOnce(
        createQuery([
          {
            vectorId: `${TASK_ID}:${ATTACHMENT_ID}:0`,
            taskId: TASK_ID,
            attachmentId: ATTACHMENT_ID,
            fileName: 'auth-notes.txt',
            mimeType: 'text/plain',
            chunkIndex: 0,
            content: 'OAuth token rotation interval is 15 minutes.',
            embedding: chunkVec,
          },
        ])
      );

      const searchRes = await request(app)
        .post('/api/ai/search-documents')
        .set('Cookie', [authCookie(MEMBER_ID)])
        .send({ query: 'token rotation interval' });

      expect(searchRes.status).toBe(200);
      expect(searchRes.body.count).toBe(1);
      expect(searchRes.body.matches[0].fileName).toBe('auth-notes.txt');
    });
  });
});
