// On-device Semantic Vector Search over precomputed SQLite-exported chunk embeddings
import vectorStore from '../../assets/vector_store.json';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

function decodeBase64ToFloat32(b64) {
  const len = b64.length;
  let pad = 0;
  if (len > 0 && b64[len - 1] === '=') pad++;
  if (len > 1 && b64[len - 2] === '=') pad++;

  const byteLen = (len * 3) / 4 - pad;
  const bytes = new Uint8Array(byteLen);

  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const e1 = B64_LOOKUP[b64.charCodeAt(i)];
    const e2 = B64_LOOKUP[b64.charCodeAt(i + 1)];
    const e3 = B64_LOOKUP[b64.charCodeAt(i + 2)];
    const e4 = B64_LOOKUP[b64.charCodeAt(i + 3)];

    const n = (e1 << 18) | (e2 << 12) | (e3 << 6) | e4;
    if (p < byteLen) bytes[p++] = (n >> 16) & 255;
    if (p < byteLen) bytes[p++] = (n >> 8) & 255;
    if (p < byteLen) bytes[p++] = n & 255;
  }

  return new Float32Array(bytes.buffer);
}

let decodedRecords = null;

function ensureDecoded() {
  if (decodedRecords) return decodedRecords;
  const records = vectorStore.records || [];
  decodedRecords = records.map((rec) => ({
    id: rec.id,
    unit: rec.unit,
    unit_title: rec.unit_title,
    topic: rec.topic,
    page: rec.page,
    text: rec.text,
    vec: decodeBase64ToFloat32(rec.v),
  }));
  return decodedRecords;
}

function normalizeVector(vec) {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i++) {
    out[i] = vec[i] / norm;
  }
  return out;
}

/**
 * Searches all textbook chunk vectors using cosine similarity (dot product on L2-normalized vectors).
 * Returns topK most semantically relevant textbook chunks.
 */
export function searchVectorStore(queryEmbedding, topK = 2) {
  if (!queryEmbedding || !queryEmbedding.length) return [];

  const records = ensureDecoded();
  const qVec = normalizeVector(queryEmbedding);
  const scored = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const cVec = rec.vec;
    let dot = 0;
    const len = Math.min(qVec.length, cVec.length);
    for (let j = 0; j < len; j++) {
      dot += qVec[j] * cVec[j];
    }
    scored.push({ rec, score: dot });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).map((s) => ({
    id: s.rec.id,
    page: s.rec.page,
    unit: s.rec.unit_title,
    topic: s.rec.topic,
    text: s.rec.text,
    score: s.score,
  }));
}
