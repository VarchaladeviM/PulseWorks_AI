const mongoose = require('mongoose');
const { Pinecone } = require('@pinecone-database/pinecone');
const DocumentChunk = require('../models/DocumentChunk');
const { cosineSimilarity } = require('./embeddingService');

function getVectorProvider() {
  if (process.env.VECTOR_DB_PROVIDER === 'mongodb') {
    return 'mongodb';
  }

  if (
    process.env.VECTOR_DB_PROVIDER === 'pinecone' ||
    (process.env.PINECONE_API_KEY &&
      (process.env.PINECONE_INDEX || process.env.PINECONE_HOST))
  ) {
    return 'pinecone';
  }

  return 'mongodb';
}

function getPineconeIndex() {
  if (!process.env.PINECONE_API_KEY) {
    const error = new Error('PINECONE_API_KEY is missing');
    error.statusCode = 503;
    throw error;
  }

  const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
  const options = {
    namespace: process.env.PINECONE_NAMESPACE || 'pulseworks-documents',
  };

  if (process.env.PINECONE_INDEX) {
    options.name = process.env.PINECONE_INDEX;
  }
  if (process.env.PINECONE_HOST) {
    options.host = process.env.PINECONE_HOST;
  }

  return pc.index(options);
}

async function upsertDocumentChunks({
  taskId,
  attachmentId,
  userId,
  fileName,
  mimeType,
  chunks,
  embeddings,
}) {
  const provider = getVectorProvider();
  const taskStr = String(taskId);
  const attStr = String(attachmentId);
  const userStr = String(userId);

  const docs = chunks.map((content, idx) => ({
    taskId,
    attachmentId,
    createdBy: userId,
    fileName,
    mimeType,
    chunkIndex: idx,
    content,
    embedding: embeddings[idx],
    vectorProvider: provider,
    vectorId: `${taskStr}:${attStr}:${idx}`,
  }));

  if (provider === 'pinecone') {
    const index = getPineconeIndex();
    const records = docs.map((doc) => ({
      id: doc.vectorId,
      values: doc.embedding,
      metadata: {
        taskId: taskStr,
        attachmentId: attStr,
        createdBy: userStr,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        chunkIndex: doc.chunkIndex,
        content: doc.content,
      },
    }));

    for (let i = 0; i < records.length; i += 100) {
      await index.upsert({ records: records.slice(i, i + 100) });
    }
  }

  await DocumentChunk.deleteMany({ taskId, attachmentId });
  if (docs.length > 0) {
    await DocumentChunk.insertMany(docs);
  }

  return {
    provider,
    indexedChunks: docs.length,
  };
}

function buildMongoFilter({ user, taskId, attachmentId }) {
  const filter = {};

  if (user && user.role !== 'admin') {
    filter.createdBy = user._id;
  }
  if (taskId) {
    filter.taskId = new mongoose.Types.ObjectId(String(taskId));
  }
  if (attachmentId) {
    filter.attachmentId = new mongoose.Types.ObjectId(String(attachmentId));
  }

  return filter;
}

async function queryMongoVectorDb({ queryEmbedding, user, taskId, attachmentId, topK }) {
  const filter = buildMongoFilter({ user, taskId, attachmentId });
  const atlasIndex = process.env.MONGO_VECTOR_SEARCH_INDEX;

  if (atlasIndex) {
    try {
      const pipeline = [
        {
          $vectorSearch: {
            index: atlasIndex,
            path: 'embedding',
            queryVector: queryEmbedding,
            numCandidates: Math.max(topK * 10, 50),
            limit: topK,
            filter,
          },
        },
        {
          $project: {
            taskId: 1,
            attachmentId: 1,
            fileName: 1,
            mimeType: 1,
            chunkIndex: 1,
            content: 1,
            vectorId: 1,
            score: { $meta: 'vectorSearchScore' },
          },
        },
      ];

      const atlasMatches = await DocumentChunk.aggregate(pipeline);
      return atlasMatches.map((item) => ({
        vectorId: item.vectorId,
        taskId: String(item.taskId),
        attachmentId: String(item.attachmentId),
        fileName: item.fileName,
        mimeType: item.mimeType,
        chunkIndex: item.chunkIndex,
        content: item.content,
        score: Number((item.score || 0).toFixed(4)),
        provider: 'mongodb-atlas',
      }));
    } catch (error) {
      console.warn(
        'MongoDB Atlas $vectorSearch unavailable, falling back to cosine similarity:',
        error.message
      );
    }
  }

  const candidateChunks = await DocumentChunk.find(filter).select(
    'taskId attachmentId fileName mimeType chunkIndex content embedding vectorId'
  );

  const scored = candidateChunks
    .map((chunk) => ({
      vectorId: chunk.vectorId,
      taskId: String(chunk.taskId),
      attachmentId: String(chunk.attachmentId),
      fileName: chunk.fileName,
      mimeType: chunk.mimeType,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      score: Number(cosineSimilarity(queryEmbedding, chunk.embedding).toFixed(4)),
      provider: 'mongodb',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

async function queryPineconeVectorDb({ queryEmbedding, user, taskId, attachmentId, topK }) {
  const index = getPineconeIndex();
  const filter = {};

  if (user && user.role !== 'admin') {
    filter.createdBy = { $eq: String(user._id) };
  }
  if (taskId) {
    filter.taskId = { $eq: String(taskId) };
  }
  if (attachmentId) {
    filter.attachmentId = { $eq: String(attachmentId) };
  }

  const response = await index.query({
    vector: queryEmbedding,
    topK,
    includeMetadata: true,
    filter: Object.keys(filter).length > 0 ? filter : undefined,
  });

  const matches = response?.matches || [];

  return matches.map((match) => ({
    vectorId: match.id,
    taskId: String(match.metadata?.taskId || ''),
    attachmentId: String(match.metadata?.attachmentId || ''),
    fileName: match.metadata?.fileName || 'Document',
    mimeType: match.metadata?.mimeType || '',
    chunkIndex: match.metadata?.chunkIndex ?? 0,
    content: match.metadata?.content || '',
    score: Number((match.score || 0).toFixed(4)),
    provider: 'pinecone',
  }));
}

async function querySimilarChunks({
  queryEmbedding,
  user,
  taskId,
  attachmentId,
  topK = 5,
}) {
  const provider = getVectorProvider();

  if (provider === 'pinecone') {
    return queryPineconeVectorDb({
      queryEmbedding,
      user,
      taskId,
      attachmentId,
      topK,
    });
  }

  return queryMongoVectorDb({
    queryEmbedding,
    user,
    taskId,
    attachmentId,
    topK,
  });
}

async function deleteAttachmentVectors({ taskId, attachmentId }) {
  const provider = getVectorProvider();

  if (provider === 'pinecone') {
    try {
      const index = getPineconeIndex();
      await index.deleteMany({
        filter: { attachmentId: { $eq: String(attachmentId) } },
      });
    } catch (error) {
      console.warn('Pinecone vector deletion warning:', error.message);
    }
  }

  await DocumentChunk.deleteMany({ taskId, attachmentId });
}

module.exports = {
  getVectorProvider,
  upsertDocumentChunks,
  querySimilarChunks,
  deleteAttachmentVectors,
};
