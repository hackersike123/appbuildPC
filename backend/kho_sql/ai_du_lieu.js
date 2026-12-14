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
  return [...new Set(tokens.filter((token) => token.length >= 3 && /\d{3,}/.test(token)))].slice(0, 4);
}

function buildReferenceSearchQuery(value, limit = 4) {
  const terms = extractReferenceSearchTerms(value);
  if (!terms.length) return null;
  const boundedLimit = Math.min(5, Math.max(1, Number(limit) || 4));
  const predicates = terms.map((_, index) => `LOWER(name) LIKE @term${index}`);
  const score = terms.map((_, index) => `CASE WHEN LOWER(name) LIKE @term${index} THEN ${terms.length - index} ELSE 0 END`).join(' + ');
  const params = { datasetName: DATASET_NAME, limit: boundedLimit };
  terms.forEach((term, index) => { params[`term${index}`] = `%${term}%`; });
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
    if (key.startsWith('term')) request.input(key, sql.NVarChar(100), value);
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
