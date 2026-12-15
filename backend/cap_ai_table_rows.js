// Keep every physical SQL table within the configured row cap after a verified
// server-side full backup.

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
  selectReferenceRecords,
  sha256Json,
  deleteUnretainedReferenceRows,
} = require('./import_ai_training_data');
const { getPool } = require('./kho_sql/ket_noi');

const PHYSICAL_TABLES = [
  'dbo.anh_tin_dang', 'dbo.bao_cao_noi_dung', 'dbo.cau_hinh', 'dbo.de_nghi',
  'dbo.du_lieu_ai', 'dbo.gia_thi_truong', 'dbo.hoi_thoai_tin_nhan', 'dbo.ket_qua_quet',
  'dbo.linh_kien', 'dbo.nguoi_dung', 'dbo.noi_dung', 'dbo.su_kien_nguoi_dung', 'dbo.tuong_tac',
];

function assertVerifiedBackupPath(value) {
  const backupPath = String(value || '');
  if (!/^\/var\/opt\/mssql\/(?:backup|data)\/PCBuildLocal_[A-Za-z0-9_.-]+\.bak$/.test(backupPath)) {
    throw new Error('A verified PCBuildLocal server backup path is required before applying the table cap');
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
    WHERE t.is_ms_shipped=0
    ORDER BY s.name, t.name;
  `).then(async (inventoryResult) => {
    const inventory = inventoryResult.recordset.map((row) => row.table_name);
    if (JSON.stringify(inventory) !== JSON.stringify(PHYSICAL_TABLES)) {
      throw new Error('Physical table inventory changed; refusing to apply a partial table-cap policy');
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

function assertReferenceCountMatches(actualCount, sourceCount, retainedCount) {
  const actual = Number(actualCount);
  if (actual !== sourceCount && actual !== retainedCount) {
    throw new Error('Live reference count is neither the full pinned corpus nor its deterministic retained subset');
  }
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
  if (state.groups.filter((row) => row.type === 'example').length > 1) {
    throw new Error('AI table has an unexpected example dataset layout');
  }
  if (state.totalRows !== state.groups.reduce((sum, row) => sum + row.count, 0)) {
    throw new Error('AI table grouped counts do not match its physical row count');
  }
  if (groupedCount(state, 'reference') > source.rawRecords.length) {
    throw new Error('Live reference row count exceeds the pinned local corpus');
  }
  if (groupedCount(state, 'training') !== source.examples.length) {
    throw new Error('Live training row count differs from the pinned local corpus');
  }
  const mandatoryNonReferenceRows = state.totalRows - groupedCount(state, 'reference');
  const referenceLimit = MAX_AI_TABLE_ROWS - mandatoryNonReferenceRows;
  if (referenceLimit < 0) throw new Error('Non-reference AI rows already exceed the table cap');
  return referenceLimit;
}

async function verifyReferenceHashes(connection, expectedRecords) {
  const result = await connection.request()
    .input('datasetName', sql.NVarChar(64), DATASET_NAME)
    .query(`
      SELECT ma AS id, ma_bam AS content_hash
      FROM dbo.du_lieu_ai
      WHERE loai_du_lieu=N'reference' AND ten_tap_du_lieu=@datasetName;
    `);
  const actual = new Map(result.recordset.map((row) => [row.id, String(row.content_hash).toLowerCase()]));
  if (actual.size !== expectedRecords.length) throw new Error('Live reference IDs are duplicated or missing');
  for (const record of expectedRecords) {
    if (actual.get(record.record_id) !== sha256Json(record)) {
      throw new Error(`Live reference hash differs from the pinned source: ${record.record_id}`);
    }
  }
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
    const referenceLimit = validateBaseline(baseline, source);
    const retainedReferences = selectReferenceRecords(source.rawRecords, source.examples, referenceLimit);
    assertReferenceCountMatches(
      groupedCount(baseline, 'reference'),
      source.rawRecords.length,
      retainedReferences.length,
    );
    const referencesToVerify = groupedCount(baseline, 'reference') === source.rawRecords.length
      ? source.rawRecords
      : retainedReferences;
    await verifyReferenceHashes(pool, referencesToVerify);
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
      duLieuAiRowsAfter: baseline.totalRows - groupedCount(baseline, 'reference') + retainedReferences.length,
      referenceRowsBefore: groupedCount(baseline, 'reference'),
      referenceRowsRetained: retainedReferences.length,
      referenceRowsDeleted: groupedCount(baseline, 'reference') - retainedReferences.length,
      retainedReferenceCountsByCategory: retainedReferences.reduce((counts, row) => {
        counts[row.category] = (counts[row.category] || 0) + 1;
        return counts;
      }, {}),
    };
    if (!apply) return { applied: false, ...plan };
    if (plan.duLieuAiRowsAfter > MAX_AI_TABLE_ROWS) throw new Error('Calculated result still exceeds the 10,000-row table limit');
    if (plan.referenceRowsDeleted <= 0) return { applied: false, reason: 'No rows need deletion', ...plan };

    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const currentState = await readTableState(transaction);
    if (JSON.stringify(currentState) !== JSON.stringify(baseline)) {
      throw new Error('SQL table contents changed after the verified full backup; transaction cancelled');
    }
    const retention = await deleteUnretainedReferenceRows(
      transaction,
      DATASET_NAME,
      retainedReferences.map((record) => ({ id: record.record_id })),
    );
    if (retention.retainedCount !== retainedReferences.length || retention.deletedCount !== plan.referenceRowsDeleted) {
      throw new Error('SQL reference retention did not match the verified 10,000-row plan');
    }
    const afterState = await readTableState(transaction);
    const expectedRows = plan.duLieuAiRowsAfter;
    if (afterState.totalRows !== expectedRows || afterState.totalRows > MAX_AI_TABLE_ROWS) {
      throw new Error(`SQL AI table postcondition failed: expected ${expectedRows}, found ${afterState.totalRows}`);
    }
    if (groupedCount(afterState, 'reference') !== retainedReferences.length
      || groupedCount(afterState, 'training') !== groupedCount(baseline, 'training')
      || groupedCount(afterState, 'example') !== groupedCount(baseline, 'example')) {
      throw new Error('SQL AI data-type counts changed outside the reference retention plan');
    }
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
    console.log('Usage: node backend/cap_ai_table_rows.js --target PCBuildLocal [--verified-backup-path <server-backup.bak>] --apply');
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
  assertReferenceCountMatches,
  capAiTableRows,
};
