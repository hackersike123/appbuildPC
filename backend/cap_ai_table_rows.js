// Keep the runtime AI table limited to approved prompt examples. Offline corpus
// data stays in local training files and may only be imported into an isolated test DB.

const path = require('node:path');
const dotenv = require('dotenv');
const sql = require('mssql');

dotenv.config({ path: path.join(__dirname, '.env') });
process.env.MSSQL_REQUEST_TIMEOUT = String(Math.max(120000, Number(process.env.MSSQL_REQUEST_TIMEOUT || 120000)));

const {
  DATASET_NAME,
  TRAINING_DATASET_NAME,
  MAX_AI_TABLE_ROWS,
  loadSourceData,
  toReferenceRow,
  toTrainingExampleRow,
} = require('./import_ai_training_data');
const { getPool, PC_AI_EXAMPLES } = require('./kho_sql/ket_noi');

const PHYSICAL_TABLES = [
  'dbo.anh_tin_dang', 'dbo.bao_cao_noi_dung', 'dbo.cau_hinh', 'dbo.de_nghi',
  'dbo.du_lieu_ai', 'dbo.gia_thi_truong', 'dbo.hoi_thoai_tin_nhan', 'dbo.ket_qua_quet',
  'dbo.linh_kien', 'dbo.nguoi_dung', 'dbo.noi_dung', 'dbo.su_kien_nguoi_dung', 'dbo.tuong_tac',
];

function assertVerifiedBackupPath(value) {
  const backupPath = String(value || '');
  if (!/^\/var\/opt\/mssql\/(?:backup|data)\/PCBuildLocal_[A-Za-z0-9_.-]+\.bak$/.test(backupPath)) {
    throw new Error('A pre-verified PCBuildLocal server backup path is required before pruning AI corpus rows');
  }
  return backupPath;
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
  if (!options.help && options.target !== 'PCBuildLocal') throw new Error('This maintenance command is restricted to PCBuildLocal');
  if (options.apply) options.verifiedBackupPath = assertVerifiedBackupPath(options.verifiedBackupPath);
  return options;
}

function readTableState(connection) {
  return connection.request().query(`
    SELECT s.name + N'.' + t.name AS table_name
    FROM sys.tables AS t
    JOIN sys.schemas AS s ON s.schema_id=t.schema_id
    WHERE t.is_ms_shipped=0 AND t.name<>N'sysdiagrams'
    ORDER BY s.name, t.name;
  `).then(async (inventoryResult) => {
    const inventory = inventoryResult.recordset.map((row) => row.table_name);
    if (JSON.stringify(inventory) !== JSON.stringify(PHYSICAL_TABLES)) {
      throw new Error('Physical table inventory changed; refusing to apply AI corpus pruning');
    }
    const groupsResult = await connection.request().query(`
      SELECT loai_du_lieu AS data_type, ten_tap_du_lieu AS dataset_name, COUNT_BIG(*) AS row_count
      FROM dbo.du_lieu_ai
      GROUP BY loai_du_lieu, ten_tap_du_lieu
      ORDER BY loai_du_lieu, ten_tap_du_lieu;
      SELECT COUNT_BIG(*) AS total_rows FROM dbo.du_lieu_ai;
    `);
    const groups = groupsResult.recordsets[0].map((row) => ({
      type: row.data_type,
      dataset: row.dataset_name,
      count: Number(row.row_count),
    }));
    const totalRows = Number(groupsResult.recordsets[1][0].total_rows);
    return { inventory, groups, totalRows };
  });
}

function groupedCount(state, type) {
  return state.groups.filter((row) => row.type === type).reduce((sum, row) => sum + row.count, 0);
}

function validateBaseline(state, source) {
  const allowedGroups = new Set([
    `reference\0${DATASET_NAME}`,
    `training\0${TRAINING_DATASET_NAME}`,
    'example\0runtime',
  ]);
  if (state.groups.some((row) => !allowedGroups.has(`${row.type}\0${row.dataset}`))) {
    throw new Error('AI table contains an unreviewed data type or dataset; refusing to prune it');
  }
  if (state.totalRows !== state.groups.reduce((sum, row) => sum + row.count, 0)) {
    throw new Error('AI table grouped counts do not match its physical row count');
  }
  const examples = state.groups.filter((row) => row.type === 'example');
  if (examples.length !== 1 || examples[0].dataset !== 'runtime' || examples[0].count !== PC_AI_EXAMPLES.length) {
    throw new Error('Runtime AI examples do not match the approved baseline');
  }
  const referenceRows = groupedCount(state, 'reference');
  if (referenceRows > source.rawRecords.length) {
    throw new Error('Live reference row count exceeds the pinned local corpus');
  }
  const trainingRows = groupedCount(state, 'training');
  if (trainingRows !== 0 && trainingRows !== source.examples.length) {
    throw new Error('Live training rows are neither empty nor the complete pinned offline dataset');
  }
  return { referenceRows, trainingRows, exampleRows: examples[0].count };
}

async function verifyReferenceHashes(connection, source) {
  const result = await connection.request()
    .input('datasetName', sql.NVarChar(64), DATASET_NAME)
    .query(`
      SELECT ma AS id, ma_bam AS content_hash
      FROM dbo.du_lieu_ai
      WHERE loai_du_lieu=N'reference' AND ten_tap_du_lieu=@datasetName;
    `);
  const expectedById = new Map(source.rawRecords.map((record) => [record.record_id, record]));
  const actualIds = new Set(result.recordset.map((row) => row.id));
  if (actualIds.size !== result.recordset.length) throw new Error('Live reference IDs are duplicated');
  for (const row of result.recordset) {
    const record = expectedById.get(row.id);
    if (!record || String(row.content_hash).toLowerCase() !== toReferenceRow(record).contentHash) {
      throw new Error(`Live reference row differs from the pinned source: ${row.id}`);
    }
  }
  return result.recordset.length;
}

async function verifyTrainingHashes(connection, source) {
  const result = await connection.request()
    .input('datasetName', sql.NVarChar(64), TRAINING_DATASET_NAME)
    .query(`
      SELECT ma AS id, thu_tu AS ordinal, ma_bam AS content_hash
      FROM dbo.du_lieu_ai
      WHERE loai_du_lieu=N'training' AND ten_tap_du_lieu=@datasetName;
    `);
  const expectedById = new Map(source.examples.map((example, ordinal) => {
    const sourceRecord = source.recordsById.get(example.record_id);
    return [example.record_id, toTrainingExampleRow(example, sourceRecord, ordinal)];
  }));
  const actualIds = new Set(result.recordset.map((row) => row.id));
  if (actualIds.size !== result.recordset.length) throw new Error('Live training IDs are duplicated');
  for (const row of result.recordset) {
    const expected = expectedById.get(row.id);
    if (!expected || Number(row.ordinal) !== expected.ordinal
      || String(row.content_hash).toLowerCase() !== expected.contentHash) {
      throw new Error(`Live training row differs from the pinned source: ${row.id}`);
    }
  }
  return result.recordset.length;
}

async function verifyRuntimeExamples(connection) {
  const result = await connection.request().query(`
    SELECT ma AS id, chu_de AS topic, cau_hoi AS userPrompt, cau_tra_loi AS assistantResponse, dang_dung AS enabled
    FROM dbo.du_lieu_ai
    WHERE loai_du_lieu=N'example' AND ten_tap_du_lieu=N'runtime';
  `);
  const actualById = new Map(result.recordset.map((row) => [row.id, row]));
  if (actualById.size !== result.recordset.length || actualById.size !== PC_AI_EXAMPLES.length) {
    throw new Error('Runtime AI examples are missing or duplicated');
  }
  for (const expected of PC_AI_EXAMPLES) {
    const actual = actualById.get(expected.id);
    if (!actual || actual.topic !== expected.topic || actual.userPrompt !== expected.userPrompt
      || actual.assistantResponse !== expected.assistantResponse || Number(actual.enabled) !== 1) {
      throw new Error(`Runtime AI example differs from the approved source: ${expected.id}`);
    }
  }
  return actualById.size;
}

async function tableRowCounts(connection) {
  const result = {};
  for (const table of PHYSICAL_TABLES) {
    const [schema, name] = table.split('.');
    const count = await connection.request().query(`SELECT COUNT_BIG(*) AS row_count FROM [${schema}].[${name}];`);
    result[table] = Number(count.recordset[0].row_count);
  }
  return result;
}

async function capAiTableRows({
  target,
  verifiedBackupPath: backupPathArgument,
  apply = false,
} = {}) {
  if (target !== 'PCBuildLocal') throw new Error('This maintenance command is restricted to PCBuildLocal');
  const verifiedBackupPath = apply ? assertVerifiedBackupPath(backupPathArgument) : null;
  const source = loadSourceData();
  const pool = await getPool();
  let transaction = null;
  let committed = false;
  try {
    const expectedServer = process.env.PCBUILD_SQL_EXPECTED_SERVER || 'sql2025';
    const identity = await pool.request().query('SELECT @@SERVERNAME AS server_name, DB_NAME() AS database_name;');
    if (identity.recordset[0].server_name !== expectedServer || identity.recordset[0].database_name !== target) {
      throw new Error('Connected SQL identity did not match the approved PCBuildLocal target');
    }
    const baseline = await readTableState(pool);
    const aiCounts = validateBaseline(baseline, source);
    await verifyReferenceHashes(pool, source);
    await verifyTrainingHashes(pool, source);
    await verifyRuntimeExamples(pool);
    const countsBefore = await tableRowCounts(pool);
    const overLimitTables = Object.entries(countsBefore).filter(([, rows]) => rows > MAX_AI_TABLE_ROWS);
    if (overLimitTables.some(([table]) => table !== 'dbo.du_lieu_ai')) {
      throw new Error('A physical table other than du_lieu_ai exceeds 10,000 rows; refusing a partial cleanup');
    }

    const plan = {
      database: target,
      physicalTableCount: baseline.inventory.length,
      tablesOverLimit: overLimitTables.map(([table, rows]) => ({ table, rows })),
      duLieuAiRowsBefore: baseline.totalRows,
      duLieuAiRowsAfter: aiCounts.exampleRows,
      referenceRowsBefore: aiCounts.referenceRows,
      referenceRowsDeleted: aiCounts.referenceRows,
      trainingRowsBefore: aiCounts.trainingRows,
      trainingRowsDeleted: aiCounts.trainingRows,
      runtimeExamplesRetained: aiCounts.exampleRows,
    };
    if (!apply) return { applied: false, ...plan };
    if (plan.duLieuAiRowsAfter > MAX_AI_TABLE_ROWS) throw new Error('Calculated result still exceeds the 10,000-row table limit');
    if (plan.referenceRowsDeleted + plan.trainingRowsDeleted <= 0) {
      return { applied: false, reason: 'No offline corpus rows remain in the runtime database', ...plan };
    }

    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const currentState = await readTableState(transaction);
    if (JSON.stringify(currentState) !== JSON.stringify(baseline)) {
      throw new Error('SQL table contents changed after the verified full backup; transaction cancelled');
    }
    await verifyReferenceHashes(transaction, source);
    await verifyTrainingHashes(transaction, source);
    await verifyRuntimeExamples(transaction);
    const referenceDelete = await transaction.request()
      .input('datasetName', sql.NVarChar(64), DATASET_NAME)
      .query(`SET NOCOUNT ON; DELETE FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'reference' AND ten_tap_du_lieu=@datasetName; SELECT @@ROWCOUNT AS deleted_count;`);
    const trainingDelete = await transaction.request()
      .input('datasetName', sql.NVarChar(64), TRAINING_DATASET_NAME)
      .query(`SET NOCOUNT ON; DELETE FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'training' AND ten_tap_du_lieu=@datasetName; SELECT @@ROWCOUNT AS deleted_count;`);
    if (Number(referenceDelete.recordset[0].deleted_count) !== plan.referenceRowsDeleted
      || Number(trainingDelete.recordset[0].deleted_count) !== plan.trainingRowsDeleted) {
      throw new Error('Deleted offline corpus rows did not match the verified pre-change inventory');
    }
    const afterState = await readTableState(transaction);
    const expectedRows = plan.duLieuAiRowsAfter;
    if (afterState.totalRows !== expectedRows || afterState.totalRows > MAX_AI_TABLE_ROWS) {
      throw new Error(`SQL AI table postcondition failed: expected ${expectedRows}, found ${afterState.totalRows}`);
    }
    if (groupedCount(afterState, 'reference') !== 0
      || groupedCount(afterState, 'training') !== 0
      || groupedCount(afterState, 'example') !== PC_AI_EXAMPLES.length) {
      throw new Error('SQL runtime AI table must contain only the approved examples after pruning');
    }
    await verifyRuntimeExamples(transaction);
    const countsAfter = await tableRowCounts(transaction);
    const stillOverLimit = Object.entries(countsAfter).filter(([, rows]) => rows > MAX_AI_TABLE_ROWS);
    if (stillOverLimit.length > 0) throw new Error('A physical SQL table still exceeds 10,000 rows after pruning');
    await transaction.commit();
    committed = true;
    return { applied: true, ...plan, verifiedBackupPath, tablesAfter: countsAfter };
  } catch (error) {
    if (transaction && !committed) {
      try { await transaction.rollback(); } catch {}
    }
    throw error;
  } finally {
    await pool.close();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: node backend/cap_ai_table_rows.js --target PCBuildLocal [--verified-backup-path <pre-verified-server-backup.bak>] --apply');
    return;
  }
  const result = await capAiTableRows(options);
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(JSON.stringify({ errorCode: error.code || null, errorNumber: error.number || null, message: error.message }));
    process.exitCode = 1;
  });
}

module.exports = {
  PHYSICAL_TABLES,
  assertVerifiedBackupPath,
  parseArgs,
  readTableState,
  validateBaseline,
  verifyReferenceHashes,
  verifyTrainingHashes,
  verifyRuntimeExamples,
  capAiTableRows,
};
