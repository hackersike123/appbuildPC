const { sql, getPool } = require('./ket_noi');

const DATASET_NAME = 'open_parts_2026_v1';

function isStaticPartReferenceRequest(value) {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');
  return /\b(?:bo|tap)\s+(?:du lieu\s+)?tham khao\b/.test(normalized)
    || /\bdu lieu tham khao(?: tinh)?\b/.test(normalized)
    || /\b(?:corpus|dataset)\b.{0,60}\b(?:tham khao|reference|static)\b/.test(normalized)
    || /\b(?:open_parts_2026_v1|pc[- ]part[- ]dataset|pc-builder-parts|docyx|iblessi)\b/.test(normalized);
}

function extractReferenceSearchTerms(value) {
  const tokens = String(value || '').normalize('NFKC').toLowerCase().match(/[a-z0-9][a-z0-9.+-]*/g) || [];
  const isModelIdentifier = (token) => (token.length >= 3 && /\d{3,}/.test(token))
    || /^[a-z]{1,4}\d{1,3}[a-z]{0,2}$/.test(token);
  return [...new Set(tokens.filter(isModelIdentifier))].slice(0, 4);
}

function extractReferenceNamePhrase(value) {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');
  const tokens = normalized.match(/[a-z0-9]+/g) || [];
  const isModelIdentifier = (token) => (token.length >= 3 && /\d{3,}/.test(token))
    || /^[a-z]{1,4}\d{1,3}[a-z]{0,2}$/.test(token);
  const modelIndex = tokens.findIndex(isModelIdentifier);
  if (modelIndex < 0) return null;

  const stopWords = new Set([
    'theo', 'bo', 'tap', 'du', 'lieu', 'tham', 'khao', 'tinh', 'socket', 'thong', 'so',
    'la', 'gi', 'nao', 'kich', 'thuoc', 'chieu', 'dai', 'rong', 'cao', 'bao', 'nhieu',
    'case', 'gpu', 'cpu', 'ram', 'psu', 'ssd', 'hdd', 'fan',
    'dataset', 'reference', 'static', 'corpus', 'budget', 'ngan', 'sach', 'trieu',
    'million', 'please', 'what', 'which', 'about', 'specs', 'specification',
    'dimension', 'dimensions', 'length', 'height', 'width', 'size', 'clearance',
    'compatible', 'support', 'fit', 'fits', 'power', 'wattage', 'recommended',
  ]);
  const phrase = [tokens[modelIndex]];
  let before = 0;
  for (let index = modelIndex - 1; index >= 0 && before < 3; index--) {
    const token = tokens[index];
    if (stopWords.has(token) || /^\d{2,}$/.test(token)) break;
    phrase.unshift(token);
    before++;
  }
  let after = 0;
  for (let index = modelIndex + 1; index < tokens.length && after < 2; index++) {
    const token = tokens[index];
    if (stopWords.has(token) || /^\d{2,}$/.test(token)) break;
    phrase.push(token);
    after++;
  }
  return phrase.join(' ');
}

function buildReferenceSearchQuery(value, limit = 4) {
  const terms = extractReferenceSearchTerms(value);
  if (!terms.length) return null;
  const namePhrase = extractReferenceNamePhrase(value);
  const boundedLimit = Math.min(5, Math.max(1, Number(limit) || 4));
  const predicates = terms.map((_, index) => `LOWER(name) LIKE @term${index}`);
  if (namePhrase) predicates.push('LOWER(name) LIKE @namePhrase');
  const scoreParts = terms.map((_, index) => `CASE WHEN LOWER(name) LIKE @term${index} THEN ${terms.length - index} ELSE 0 END`);
  if (namePhrase) scoreParts.unshift('CASE WHEN LOWER(name) LIKE @namePhrase THEN 100 ELSE 0 END');
  const score = scoreParts.join(' + ');
  const params = { datasetName: DATASET_NAME, limit: boundedLimit };
  terms.forEach((term, index) => { params[`term${index}`] = `%${term}%`; });
  if (namePhrase) params.namePhrase = `%${namePhrase}%`;
  return {
    text: `SELECT TOP (@limit) id, category, name, specsJson, sourceDataset, sourceUrl,
                  sourceCommit, snapshotDate, lastVerified, license,
                  (${score}) AS matchScore
           FROM dbo.ai_external_parts_reference
           WHERE enabled = 1 AND datasetName = @datasetName
             AND (${predicates.join(' OR ')})
           ORDER BY matchScore DESC, snapshotDate DESC, name;`,
    params,
  };
}

async function searchExternalPartReferences(query, limit = 4) {
  const plan = buildReferenceSearchQuery(query, limit);
  if (!plan) return [];
  const pool = await getPool();
  const request = pool.request()
    .input('datasetName', sql.NVarChar(64), plan.params.datasetName)
    .input('limit', sql.Int, plan.params.limit);
  for (const [key, value] of Object.entries(plan.params)) {
    if (key.startsWith('term') || key === 'namePhrase') request.input(key, sql.NVarChar(100), value);
  }
  const result = await request.query(plan.text);
  return result.recordset;
}

module.exports = {
  DATASET_NAME,
  isStaticPartReferenceRequest,
  extractReferenceSearchTerms,
  buildReferenceSearchQuery,
  searchExternalPartReferences,
};
