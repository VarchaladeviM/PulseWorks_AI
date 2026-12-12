const { PDFParse } = require('pdf-parse');

const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
];

function isDocumentMimeType(mimeType) {
  return DOCUMENT_MIME_TYPES.includes(mimeType);
}

function normalizeExtractedText(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractTextFromBuffer(buffer, mimeType) {
  if (!buffer || !buffer.length) {
    return '';
  }

  if (mimeType === 'application/pdf') {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const result = await parser.getText();
      return normalizeExtractedText(result?.text || '');
    } finally {
      await parser.destroy().catch(() => {});
    }
  }

  const rawText = buffer.toString('utf8');

  if (mimeType === 'application/json') {
    try {
      const parsed = JSON.parse(rawText);
      return normalizeExtractedText(JSON.stringify(parsed, null, 2));
    } catch {
      return normalizeExtractedText(rawText);
    }
  }

  return normalizeExtractedText(rawText);
}

function chunkText(text, options = {}) {
  const chunkSize = Math.max(100, options.chunkSize || 800);
  const overlap = Math.min(Math.max(0, options.overlap || 150), Math.floor(chunkSize / 2));

  const cleaned = normalizeExtractedText(text);
  if (!cleaned) return [];

  if (cleaned.length <= chunkSize) {
    return [cleaned];
  }

  const chunks = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    if (end < cleaned.length) {
      const windowSlice = cleaned.slice(start, end);
      const minBreak = Math.floor(chunkSize * 0.5);
      const breakCandidates = [
        windowSlice.lastIndexOf('\n\n'),
        windowSlice.lastIndexOf('\n'),
        windowSlice.lastIndexOf('. '),
        windowSlice.lastIndexOf(' '),
      ];

      const bestBreak = breakCandidates.find((idx) => idx >= minBreak);
      if (bestBreak !== undefined) {
        end = start + bestBreak + 1;
      }
    }

    const piece = cleaned.slice(start, end).trim();
    if (piece) {
      chunks.push(piece);
    }

    if (end >= cleaned.length) {
      break;
    }

    const nextStart = end - overlap;
    start = nextStart > start ? nextStart : end;
  }

  return chunks;
}

module.exports = {
  DOCUMENT_MIME_TYPES,
  isDocumentMimeType,
  extractTextFromBuffer,
  chunkText,
};
