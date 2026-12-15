// Import reference and training rows into the typed du_lieu_ai table.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dotenv = require('dotenv');
const sql = require('mssql');

dotenv.config({ path: path.join(__dirname, '.env') });

const REPO_ROOT = path.resolve(__dirname, '..');
const RAW_FILE = path.join(REPO_ROOT, 'training', 'data', 'external_parts_2026', 'pc_parts_reference_full.jsonl');
const SFT_FILE = path.join(REPO_ROOT, 'training', 'data', 'pc_external_parts_sft_2026.jsonl');
const MANIFEST_FILE = path.join(REPO_ROOT, 'training', 'data', 'external_parts_2026', 'manifest.json');
const DATASET_NAME = 'open_parts_2026_v1';
const TRAINING_DATASET_NAME = 'pc_external_parts_sft_2026';
const ALLOWED_TARGETS = new Set(['PCBuildLocal', 'PCBuildLocal_AIDataTest']);
const BATCH_SIZE = 750;
const MAX_AI_TABLE_ROWS = 10000;

function sortedValue(value) {
  if (Array.isArray(value)) return value.map(sortedValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedValue(value[key])]));
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(sortedValue(value));
}

function sha256Json(value) {
  return crypto.createHash('sha256').update(stableJson(value), 'utf8').digest('hex');
}

function sha256File(filePath) {
  const digest = crypto.createHash('sha256');
  digest.update(fs.readFileSync(filePath));
  return digest.digest('hex');
}

function toSqlDate(value) {
  if (!value) return null;
  const text = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`Invalid SQL date: ${text}`);
  return new Date(`${text}T00:00:00.000Z`);
}

function toReferenceRow(record) {
  const provenance = record.provenance || {};
  return {
    dataType: 'reference',
    datasetName: DATASET_NAME,
    id: record.record_id,
    category: record.category,
    name: record.name,
    specsJson: stableJson(record.specs),
    sourceDataset: provenance.source_dataset,
    sourceUrl: provenance.source_url || null,
    sourceCommit: provenance.source_commit,
    snapshotDate: toSqlDate(provenance.snapshot_date),
    lastVerified: toSqlDate(provenance.last_verified),
    license: provenance.license,
    contentHash: sha256Json(record),
  };
}

function toTrainingExampleRow(example, sourceRecord, ordinal) {
  const user = example.messages?.find((message) => message.role === 'user');
  const assistant = example.messages?.find((message) => message.role === 'assistant');
  const provenance = example.provenance || {};
  if (!user?.content || !assistant?.content || !sourceRecord) {
    throw new Error(`Invalid SFT example or missing source record: ${example.record_id}`);
  }
  const row = {
    dataType: 'training',
    datasetName: TRAINING_DATASET_NAME,
    id: example.record_id,
    ordinal,
    category: sourceRecord.category,
    userPrompt: user.content,
    assistantResponse: assistant.content,
    sourceDataset: provenance.source_dataset,
    sourceUrl: provenance.source_url || null,
    provenanceJson: stableJson(provenance),
  };
  row.contentHash = sha256Json(row);
  return row;
}

function decideInsert(existingHash, incomingHash) {
  if (existingHash == null) return 'insert';
  if (String(existingHash).toLowerCase() === String(incomingHash).toLowerCase()) return 'skip';
  throw new Error('Existing row content mismatch; refusing overwrite');
}

function selectReferenceRecords(rawRecords, examples, limit) {
  const maxRows = Number(limit);
  if (!Number.isInteger(maxRows) || maxRows < 0) throw new Error('Reference retention limit must be a non-negative integer');
  if (rawRecords.length <= maxRows) return rawRecords.slice();

  const byId = new Map(rawRecords.map((record) => [record.record_id, record]));
  const requiredIds = new Set(examples.map((example) => example.record_id));
  for (const record of rawRecords) {
    if (record.provenance?.last_verified) requiredIds.add(record.record_id);
  }
  for (const id of requiredIds) {
    if (!byId.has(id)) throw new Error(`Required retained reference is missing: ${id}`);
  }
  if (requiredIds.size > maxRows) {
    throw new Error(`The ${requiredIds.size} SFT-linked or directly verified references exceed the ${maxRows}-row table budget`);
  }

  const candidatesByCategory = new Map();
  for (const record of rawRecords) {
    if (requiredIds.has(record.record_id)) continue;
    const records = candidatesByCategory.get(record.category) || [];
    records.push(record);
    candidatesByCategory.set(record.category, records);
  }
  const remainingSlots = maxRows - requiredIds.size;
  const candidateCount = [...candidatesByCategory.values()].reduce((sum, records) => sum + records.length, 0);
  if (remainingSlots > candidateCount) throw new Error('Reference retention limit exceeds the available source rows');

  const quotas = [...candidatesByCategory.entries()].map(([category, records]) => {
    const exact = candidateCount === 0 ? 0 : (remainingSlots * records.length) / candidateCount;
    return { category, records, quota: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let unassigned = remainingSlots - quotas.reduce((sum, item) => sum + item.quota, 0);
  quotas.sort((a, b) => b.remainder - a.remainder || a.category.localeCompare(b.category));
  for (const item of quotas) {
    if (unassigned <= 0) break;
    if (item.quota < item.records.length) {
      item.quota += 1;
      unassigned -= 1;
    }
  }
  if (unassigned !== 0) throw new Error('Unable to distribute the reference retention budget');

  const selectedIds = new Set(requiredIds);
  for (const { records, quota } of quotas) {
    const ranked = records
      .map((record) => ({
        record,
        rank: crypto.createHash('sha256').update(record.record_id, 'utf8').digest('hex'),
      }))
      .sort((a, b) => a.rank.localeCompare(b.rank) || a.record.record_id.localeCompare(b.record.record_id));
    for (const { record } of ranked.slice(0, quota)) selectedIds.add(record.record_id);
  }
  return rawRecords.filter((record) => selectedIds.has(record.record_id));
}

function assertAllowedTarget(target) {
  const normalized = String(target || '');
  if (!ALLOWED_TARGETS.has(normalized)) throw new Error(`Refusing SQL target database: ${normalized || '(empty)'}`);
  return normalized;
}

function readJsonl(filePath) {
  return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

function assertNoPriceFields(value, pathLabel = 'record') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoPriceFields(item, `${pathLabel}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (/price|cost/i.test(key)) throw new Error(`Price/cost field survived training-data filter: ${pathLabel}.${key}`);
    assertNoPriceFields(child, `${pathLabel}.${key}`);
  }
}

function loadSourceData() {
  for (const filePath of [RAW_FILE, SFT_FILE, MANIFEST_FILE]) {
    if (!fs.existsSync(filePath)) throw new Error(`Required input is missing: ${filePath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
  if (sha256File(RAW_FILE) !== manifest.sha256.raw_jsonl || sha256File(SFT_FILE) !== manifest.sha256.sft_jsonl) {
    throw new Error('Input SHA-256 does not match the pinned corpus manifest');
  }
  const rawRecords = readJsonl(RAW_FILE);
  const examples = readJsonl(SFT_FILE);
  if (rawRecords.length !== Number(manifest.records.total) || examples.length !== Number(manifest.sft.examples)) {
    throw new Error('Input row counts do not match the corpus manifest');
  }
  const recordsById = new Map();
  for (const record of rawRecords) {
    if (!record.record_id || record.record_id.length > 64 || recordsById.has(record.record_id)) throw new Error(`Duplicate/empty reference ID: ${record.record_id}`);
    if (!record.name || record.name.length > 300 || !record.category || record.category.length > 32 || !record.provenance?.source_dataset) throw new Error(`Incomplete reference row: ${record.record_id}`);
    if (!record.provenance.source_commit || record.provenance.source_commit.length > 40 || !record.provenance.snapshot_date || !record.provenance.license || record.provenance.license.length > 32) {
      throw new Error(`Incomplete source provenance: ${record.record_id}`);
    }
    if (record.provenance.source_dataset.length > 200 || (record.provenance.source_url || '').length > 1000) throw new Error(`Source field exceeds SQL column width: ${record.record_id}`);
    assertNoPriceFields(record.specs, record.record_id);
    recordsById.set(record.record_id, record);
  }
  const promptSet = new Set();
  for (const example of examples) {
    if (!recordsById.has(example.record_id)) throw new Error(`SFT source record missing: ${example.record_id}`);
    const prompt = String(example.messages?.find((message) => message.role === 'user')?.content || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!prompt || promptSet.has(prompt)) throw new Error(`Duplicate/empty SFT prompt: ${example.record_id}`);
    promptSet.add(prompt);
    assertNoPriceFields(example.messages, example.record_id);
  }
  return { manifest, rawRecords, examples, recordsById };
}

function schemaSql() {
  return `
    IF OBJECT_ID(N'dbo.du_lieu_ai', N'U') IS NULL
       OR OBJECT_ID(N'dbo.ai_external_parts_reference', N'V') IS NULL
       OR OBJECT_ID(N'dbo.ai_training_examples', N'V') IS NULL
      THROW 51000, N'Không thấy schema AI compact; hãy khởi tạo schema trước khi nhập dữ liệu.', 1;
  `;
}

function makeBulkTable(tableName, columns, rows) {
  const table = new sql.Table(tableName.split('.').pop());
  table.schema = 'dbo';
  table.create = false;
  for (const [name, type, nullable = true] of columns) table.columns.add(name, type, { nullable });
  for (const row of rows) table.rows.add(...row);
  return table;
}

const REFERENCE_COLUMNS = [
  ['loai_du_lieu', sql.NVarChar(16), false],
  ['ten_tap_du_lieu', sql.NVarChar(64), false],
  ['ma', sql.NVarChar(64), false],
  ['loai_linh_kien', sql.NVarChar(32), false],
  ['ten_san_pham', sql.NVarChar(300), false],
  ['thong_so_json', sql.NVarChar(sql.MAX), false],
  ['nguon_tap', sql.NVarChar(200), false],
  ['lien_ket_nguon', sql.NVarChar(1000), true],
  ['ma_commit', sql.NVarChar(40), false],
  ['ngay_snapshot', sql.Date, false],
  ['kiem_chung_luc', sql.Date, true],
  ['giay_phep', sql.NVarChar(32), false],
  ['ma_bam', sql.Char(64), false],
];

const TRAINING_COLUMNS = [
  ['loai_du_lieu', sql.NVarChar(16), false],
  ['ten_tap_du_lieu', sql.NVarChar(64), false],
  ['ma', sql.NVarChar(64), false],
  ['thu_tu', sql.Int, false],
  ['loai_vi_du', sql.NVarChar(32), false],
  ['cau_hoi', sql.NVarChar(sql.MAX), false],
  ['cau_tra_loi', sql.NVarChar(sql.MAX), false],
  ['nguon_tap', sql.NVarChar(200), false],
  ['lien_ket_nguon', sql.NVarChar(1000), true],
  ['nguon_goc_json', sql.NVarChar(sql.MAX), false],
  ['ma_bam', sql.Char(64), false],
];

function referenceValues(row) {
  return [row.dataType, row.datasetName, row.id, row.category, row.name, row.specsJson, row.sourceDataset, row.sourceUrl,
    row.sourceCommit, row.snapshotDate, row.lastVerified, row.license, row.contentHash];
}

function trainingValues(row) {
  return [row.dataType, row.datasetName, row.id, row.ordinal, row.category, row.userPrompt, row.assistantResponse,
    row.sourceDataset, row.sourceUrl, row.provenanceJson, row.contentHash];
}

async function existingHashes(transaction, dataType, datasetName) {
  const result = await transaction.request()
    .input('dataType', sql.NVarChar(16), dataType)
    .input('datasetName', sql.NVarChar(64), datasetName)
    .query('SELECT ma AS id, ma_bam AS contentHash FROM dbo.du_lieu_ai WHERE loai_du_lieu=@dataType AND ten_tap_du_lieu=@datasetName;');
  return new Map(result.recordset.map((row) => [row.id, row.contentHash]));
}

async function insertBatches(transaction, tableName, columns, rows, valueBuilder) {
  let inserted = 0;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const chunk = rows.slice(start, start + BATCH_SIZE);
    const table = makeBulkTable(`dbo.${tableName}`, columns, chunk.map(valueBuilder));
    const result = await transaction.request().bulk(table, { checkConstraints: true, fireTriggers: false, keepNulls: false });
    inserted += Number(result.rowsAffected || 0) || chunk.length;
  }
  return inserted;
}

async function deleteUnretainedReferenceRows(transaction, datasetName, retainedRows) {
  const retainedIds = retainedRows.map((row) => row.id || row.record_id);
  if (retainedIds.some((id) => !id) || new Set(retainedIds).size !== retainedIds.length) {
    throw new Error('Retained reference IDs must be present and unique');
  }
  const counts = await transaction.request()
    .input('datasetName', sql.NVarChar(64), datasetName)
    .input('retainedIds', sql.NVarChar(sql.MAX), JSON.stringify(retainedIds))
    .query(`
      SET NOCOUNT ON;
      DECLARE @pcbuild_retained_reference TABLE (
        ma NVARCHAR(64) NOT NULL PRIMARY KEY
      );
      INSERT INTO @pcbuild_retained_reference(ma)
      SELECT [value] FROM OPENJSON(@retainedIds);
      SELECT COUNT_BIG(*) AS retained_count
      FROM dbo.du_lieu_ai AS d
      JOIN @pcbuild_retained_reference AS k ON k.ma=d.ma
      WHERE d.loai_du_lieu=N'reference' AND d.ten_tap_du_lieu=@datasetName;
      DELETE d
      FROM dbo.du_lieu_ai AS d
      WHERE d.loai_du_lieu=N'reference' AND d.ten_tap_du_lieu=@datasetName
        AND NOT EXISTS (SELECT 1 FROM @pcbuild_retained_reference AS k WHERE k.ma=d.ma);
      SELECT @@ROWCOUNT AS deleted_count;
    `);
  return {
    retainedCount: Number(counts.recordsets[0][0].retained_count),
    deletedCount: Number(counts.recordsets[1][0].deleted_count),
  };
}

async function importCorpus({ target, verifiedBackupPath, apply = false } = {}) {
  const database = assertAllowedTarget(target);
  if (!apply) throw new Error('Pass --apply after confirming the verified pre-change backup.');
  if (!/^\/var\/opt\/mssql\/(?:backup|data)\/PCBuildLocal_[A-Za-z0-9_.-]+\.bak$/.test(String(verifiedBackupPath || ''))) {
    throw new Error('A verified server-side PCBuildLocal backup path is required before import.');
  }
  const source = loadSourceData();
  const expectedServer = process.env.PCBUILD_SQL_EXPECTED_SERVER || 'sql2025';
  const config = {
    server: process.env.MSSQL_SERVER,
    port: Number(process.env.MSSQL_PORT),
    user: process.env.MSSQL_USER,
    password: process.env.MSSQL_PASSWORD,
    database,
    options: {
      encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
      trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true',
    },
    connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 15000),
    requestTimeout: Math.max(120000, Number(process.env.MSSQL_REQUEST_TIMEOUT || 120000)),
  };
  const pool = await new sql.ConnectionPool(config).connect();
  const transaction = new sql.Transaction(pool);
  let committed = false;
  try {
    const identity = await pool.request().query('SELECT @@SERVERNAME AS server_name, DB_NAME() AS database_name;');
    const actual = identity.recordset[0];
    if (actual.server_name !== expectedServer || actual.database_name !== database) {
      throw new Error(`Target mismatch: expected ${expectedServer}/${database}, found ${actual.server_name}/${actual.database_name}`);
    }
    const baseline = await pool.request().query(`
      SELECT (SELECT COUNT_BIG(*) FROM dbo.products) AS products_count,
             (SELECT COUNT_BIG(*) FROM dbo.market) AS market_count,
             (SELECT COUNT_BIG(*) FROM dbo.ai_pc_examples) AS ai_pc_examples_count;
    `);
    const baselineCounts = baseline.recordset[0];

    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    await transaction.request().query(schemaSql());

    const existingReferences = await existingHashes(transaction, 'reference', DATASET_NAME);
    const existingExamples = await existingHashes(transaction, 'training', TRAINING_DATASET_NAME);
    const trainingRows = [];
    for (let ordinal = 0; ordinal < source.examples.length; ordinal += 1) {
      const example = source.examples[ordinal];
      const record = source.recordsById.get(example.record_id);
      const row = toTrainingExampleRow(example, record, ordinal);
      const decision = decideInsert(existingExamples.get(row.id), row.contentHash);
      if (decision === 'insert') trainingRows.push(row);
    }

    const tableState = await transaction.request()
      .input('referenceDataset', sql.NVarChar(64), DATASET_NAME)
      .query(`
        SELECT COUNT_BIG(*) AS total_rows,
               SUM(CASE WHEN loai_du_lieu=N'reference' THEN 1 ELSE 0 END) AS reference_rows,
               SUM(CASE WHEN loai_du_lieu=N'reference' AND ten_tap_du_lieu<>@referenceDataset THEN 1 ELSE 0 END) AS other_reference_rows,
               SUM(CASE WHEN loai_du_lieu<>N'reference' THEN 1 ELSE 0 END) AS non_reference_rows
        FROM dbo.du_lieu_ai;
      `);
    const currentTableState = tableState.recordset[0];
    const referenceLimit = MAX_AI_TABLE_ROWS
      - Number(currentTableState.other_reference_rows || 0)
      - Number(currentTableState.non_reference_rows || 0)
      - trainingRows.length;
    if (referenceLimit < 0) throw new Error('Non-reference and other-dataset rows already exceed the du_lieu_ai table limit');
    const retainedReferences = selectReferenceRecords(source.rawRecords, source.examples, referenceLimit);
    const referenceRows = [];
    for (const record of retainedReferences) {
      const row = toReferenceRow(record);
      const decision = decideInsert(existingReferences.get(row.id), row.contentHash);
      if (decision === 'insert') referenceRows.push(row);
    }

    const referenceInserted = await insertBatches(
      transaction, 'du_lieu_ai', REFERENCE_COLUMNS, referenceRows, referenceValues,
    );
    const trainingInserted = await insertBatches(
      transaction, 'du_lieu_ai', TRAINING_COLUMNS, trainingRows, trainingValues,
    );
    const retention = await deleteUnretainedReferenceRows(
      transaction,
      DATASET_NAME,
      retainedReferences.map((record) => ({ id: record.record_id })),
    );
    if (retention.retainedCount !== retainedReferences.length) {
      throw new Error(`Retained reference count mismatch: expected ${retainedReferences.length}, found ${retention.retainedCount}`);
    }

    const counts = await transaction.request()
      .input('referenceDataset', sql.NVarChar(64), DATASET_NAME)
      .input('trainingDataset', sql.NVarChar(64), TRAINING_DATASET_NAME)
      .query(`
        SELECT (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai) AS total_ai_rows,
               (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'reference' AND ten_tap_du_lieu=@referenceDataset) AS reference_dataset_count,
               (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'training' AND ten_tap_du_lieu=@trainingDataset) AS training_count,
               (SELECT COUNT_BIG(*) FROM dbo.products) AS products_count,
               (SELECT COUNT_BIG(*) FROM dbo.market) AS market_count,
               (SELECT COUNT_BIG(*) FROM dbo.ai_pc_examples) AS ai_pc_examples_count;
      `);
    const actualCounts = counts.recordset[0];
    if (Number(actualCounts.total_ai_rows) > MAX_AI_TABLE_ROWS) {
      throw new Error(`du_lieu_ai table limit exceeded: ${actualCounts.total_ai_rows} rows`);
    }
    if (Number(actualCounts.reference_dataset_count) !== retainedReferences.length) {
      throw new Error(`Reference count mismatch: expected ${retainedReferences.length}, found ${actualCounts.reference_dataset_count}`);
    }
    if (Number(actualCounts.training_count) !== source.examples.length) {
      throw new Error(`Training count mismatch: expected ${source.examples.length}, found ${actualCounts.training_count}`);
    }
    for (const field of ['products_count', 'market_count', 'ai_pc_examples_count']) {
      if (Number(actualCounts[field]) !== Number(baselineCounts[field])) {
        throw new Error(`Unrelated table changed during import: ${field}`);
      }
    }

    const sampleId = 'tfh-c0a9e83e95b8c883';
    const sample = await transaction.request()
      .input('datasetName', sql.NVarChar(64), DATASET_NAME)
      .input('id', sql.NVarChar(64), sampleId)
      .query(`SELECT id, category, name, specsJson, sourceDataset, sourceUrl, snapshotDate, license
              FROM dbo.ai_external_parts_reference WHERE datasetName=@datasetName AND id=@id;`);
    if (sample.recordset.length !== 1 || sample.recordset[0].name !== 'AMD Ryzen 7 7700X') {
      throw new Error('SQL read-back did not return the expected 7700X reference row');
    }
    if (JSON.parse(sample.recordset[0].specsJson).socket !== 'AM5') {
      throw new Error('SQL read-back returned an unexpected socket for the 7700X sample');
    }

    await transaction.commit();
    committed = true;
    return {
      server: actual.server_name,
      database: actual.database_name,
      verifiedBackupPath,
      referenceDataset: DATASET_NAME,
      sourceReferenceRows: source.rawRecords.length,
      referenceRows: Number(actualCounts.reference_dataset_count),
      referenceInserted,
      referenceDeleted: retention.deletedCount,
      trainingDataset: TRAINING_DATASET_NAME,
      trainingRows: Number(actualCounts.training_count),
      trainingInserted,
      productsCountUnchanged: Number(actualCounts.products_count),
      marketCountUnchanged: Number(actualCounts.market_count),
      aiPcExamplesCountUnchanged: Number(actualCounts.ai_pc_examples_count),
      sqlReadback: {
        id: sample.recordset[0].id,
        category: sample.recordset[0].category,
        name: sample.recordset[0].name,
        socket: JSON.parse(sample.recordset[0].specsJson).socket,
        sourceDataset: sample.recordset[0].sourceDataset,
        snapshotDate: sample.recordset[0].snapshotDate,
      },
    };
  } catch (error) {
    if (!committed) {
      try { await transaction.rollback(); } catch {}
    }
    throw error;
  } finally {
    await pool.close();
  }
}

function parseArgs(argv) {
  const options = { target: null, verifiedBackupPath: null, apply: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--target') options.target = argv[++index];
    else if (arg === '--verified-backup-path') options.verifiedBackupPath = argv[++index];
    else if (arg === '--apply') options.apply = true;
    else if (arg === '--help') options.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: node backend/import_ai_training_data.js --target <PCBuildLocal|PCBuildLocal_AIDataTest> --verified-backup-path <server-path> --apply');
    return;
  }
  if (!options.target || !options.verifiedBackupPath) throw new Error('Target database and verified server backup path are required.');
  const result = await importCorpus(options);
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(JSON.stringify({ errorCode: error.code, errorNumber: error.number, message: error.message }));
    process.exitCode = 1;
  });
}

module.exports = {
  DATASET_NAME,
  TRAINING_DATASET_NAME,
  stableJson,
  sha256Json,
  MAX_AI_TABLE_ROWS,
  selectReferenceRecords,
  deleteUnretainedReferenceRows,
  toReferenceRow,
  toTrainingExampleRow,
  decideInsert,
  assertAllowedTarget,
  loadSourceData,
  importCorpus,
  parseArgs,
};
