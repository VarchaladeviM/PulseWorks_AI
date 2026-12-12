const axios = require('axios');

const DEFAULT_LOCAL_DIMENSIONS = 384;
const DEFAULT_EMBEDDING_MODEL = 'openai/text-embedding-3-small';

function fnv1aHash(str, seed = 2166136261) {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function createLocalEmbedding(text, dimensions = DEFAULT_LOCAL_DIMENSIONS) {
  const vector = new Array(dimensions).fill(0);
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();

  if (!normalized) {
    return vector;
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const features = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    features.push({ key: `w:${token}`, weight: 1.5 });

    if (i + 1 < tokens.length) {
      features.push({ key: `b:${token}_${tokens[i + 1]}`, weight: 1.2 });
    }

    if (token.length >= 4) {
      for (let j = 0; j <= token.length - 3; j += 1) {
        features.push({ key: `g:${token.slice(j, j + 3)}`, weight: 0.4 });
      }
    }
  }

  for (const { key, weight } of features) {
    const idx = fnv1aHash(key, 2166136261) % dimensions;
    const sign = (fnv1aHash(key, 374761393) & 1) === 0 ? 1 : -1;
    vector[idx] += sign * weight;
  }

  let norm = 0;
  for (let i = 0; i < dimensions; i += 1) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < dimensions; i += 1) {
      vector[i] = Number((vector[i] / norm).toFixed(6));
    }
  }

  return vector;
}

async function requestRemoteEmbeddings(texts) {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  const useOpenRouter = Boolean(openRouterKey);
  const apiKey = openRouterKey || openAiKey;

  if (!apiKey) {
    return null;
  }

  const endpoint = useOpenRouter
    ? 'https://openrouter.ai/api/v1/embeddings'
    : 'https://api.openai.com/v1/embeddings';

  const model = process.env.EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL;

  const response = await axios.post(
    endpoint,
    {
      model,
      input: texts,
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 20000,
    }
  );

  const items = response.data?.data;
  if (!Array.isArray(items) || items.length !== texts.length) {
    throw new Error('Invalid embedding response from provider');
  }

  return items
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((item) => item.embedding);
}

async function generateEmbeddings(texts) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  const dimensions =
    Number.parseInt(process.env.EMBEDDING_DIMENSIONS, 10) || DEFAULT_LOCAL_DIMENSIONS;

  if (
    process.env.EMBEDDING_PROVIDER !== 'local' &&
    (process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY)
  ) {
    try {
      const remoteVectors = await requestRemoteEmbeddings(texts);
      if (remoteVectors) {
        return remoteVectors;
      }
    } catch (error) {
      if (process.env.EMBEDDING_FALLBACK === 'false') {
        throw error;
      }
      console.warn(
        'Remote embedding request failed; falling back to local embeddings:',
        error.message
      );
    }
  }

  return texts.map((text) => createLocalEmbedding(text, dimensions));
}

async function generateEmbedding(text) {
  const [embedding] = await generateEmbeddings([text]);
  return embedding;
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    magA += a * a;
    magB += b * b;
  }

  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;

  return dot / denom;
}

module.exports = {
  DEFAULT_LOCAL_DIMENSIONS,
  createLocalEmbedding,
  generateEmbedding,
  generateEmbeddings,
  cosineSimilarity,
};
