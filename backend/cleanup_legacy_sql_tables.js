require('dotenv').config();

const sql = require('mssql');

const TARGET_DATABASE = 'PCBuildLocal';
const TABLES = [
  ['users', 'nguoi_dung'],
  ['areas', 'khu_vuc'],
  ['products', 'linh_kien'],
  ['builds', 'cau_hinh'],
  ['alerts', 'canh_bao_gia'],
  ['notifications', 'thong_bao'],
  ['support_requests', 'yeu_cau_ho_tro'],
  ['ai_pc_examples', 'vi_du_tu_van_ai'],
  ['ai_external_parts_reference', 'tham_khao_linh_kien_ai'],
  ['ai_training_examples', 'du_lieu_huan_luyen_ai'],
  ['market', 'market'],
  ['market_history', 'market_history'],
  ['conversations', 'conversations'],
  ['messages', 'messages'],
  ['scans', 'ket_qua_quet'],
  ['scan_candidates', 'scan_candidates'],
  ['password_reset_tokens', 'password_reset_tokens']
];

const DROP_ORDER = [
  'legacy_scan_candidates', 'legacy_messages', 'legacy_password_reset_tokens',
  'legacy_notifications', 'legacy_support_requests', 'legacy_alerts', 'legacy_scans',
  'legacy_market_history', 'legacy_market', 'legacy_builds', 'legacy_conversations',
  'legacy_ai_training_examples', 'legacy_ai_external_parts_reference', 'legacy_ai_pc_examples',
  'legacy_products', 'legacy_users', 'legacy_areas'
];

const NEW_COUNT_QUERIES = {
  users: 'SELECT COUNT_BIG(*) AS total FROM dbo.nguoi_dung',
  areas: 'SELECT COUNT_BIG(*) AS total FROM dbo.khu_vuc',
  products: 'SELECT COUNT_BIG(*) AS total FROM dbo.linh_kien',
  builds: 'SELECT COUNT_BIG(*) AS total FROM dbo.cau_hinh',
  alerts: 'SELECT COUNT_BIG(*) AS total FROM dbo.canh_bao_gia',
  notifications: 'SELECT COUNT_BIG(*) AS total FROM dbo.thong_bao',
  support_requests: 'SELECT COUNT_BIG(*) AS total FROM dbo.yeu_cau_ho_tro',
  ai_pc_examples: 'SELECT COUNT_BIG(*) AS total FROM dbo.vi_du_tu_van_ai',
  ai_external_parts_reference: 'SELECT COUNT_BIG(*) AS total FROM dbo.tham_khao_linh_kien_ai',
  ai_training_examples: 'SELECT COUNT_BIG(*) AS total FROM dbo.du_lieu_huan_luyen_ai',
  market: "SELECT COUNT_BIG(*) AS total FROM dbo.gia_thi_truong WHERE loai_ban_ghi=N'hien_tai'",
  market_history: "SELECT COUNT_BIG(*) AS total FROM dbo.gia_thi_truong WHERE loai_ban_ghi=N'lich_su'",
  conversations: 'SELECT COUNT_BIG(*) AS total FROM dbo.conversations',
  messages: 'SELECT COUNT_BIG(*) AS total FROM dbo.messages',
  scans: 'SELECT COUNT_BIG(*) AS total FROM dbo.ket_qua_quet',
  scan_candidates: 'SELECT COUNT_BIG(*) AS total FROM dbo.scan_candidates',
  password_reset_tokens: 'SELECT COUNT_BIG(*) AS total FROM dbo.password_reset_tokens'
};

async function main() {
  const database = String(process.env.MSSQL_DATABASE || '');
  if (database !== TARGET_DATABASE || !process.argv.includes(`--target=${TARGET_DATABASE}`) || !process.argv.includes('--drop-verified-legacy')) {
    throw new Error(`Hãy xác nhận ${TARGET_DATABASE} và nội dung cũ đã được đối chiếu bằng --target=${TARGET_DATABASE} --drop-verified-legacy.`);
  }
  const pool = await new sql.ConnectionPool({
    server: process.env.MSSQL_SERVER,
    port: Number(process.env.MSSQL_PORT),
    user: process.env.MSSQL_USER,
    password: process.env.MSSQL_PASSWORD,
    database,
    options: {
      encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
      trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true'
    },
    connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 10000),
    requestTimeout: Number(process.env.MSSQL_REQUEST_TIMEOUT || 120000)
  }).connect();
  const transaction = new sql.Transaction(pool);
  try {
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const request = () => new sql.Request(transaction);
    const identity = await request().query(`
      SELECT DB_NAME() AS databaseName,
             OBJECT_ID(N'dbo.nguoi_dung', N'U') AS userTable,
             OBJECT_ID(N'dbo.linh_kien', N'U') AS productTable
    `);
    if (identity.recordset[0]?.databaseName !== TARGET_DATABASE || !identity.recordset[0]?.userTable || !identity.recordset[0]?.productTable) {
      throw new Error('Không xác minh được database/schema đích; không xóa dữ liệu cũ.');
    }

    const legacyState = await request().query(`
      SELECT name FROM sys.tables
      WHERE schema_id = SCHEMA_ID(N'dbo') AND name LIKE N'legacy[_]%'
    `);
    const foundLegacy = new Set(legacyState.recordset.map((row) => row.name));
    const missing = DROP_ORDER.filter((name) => !foundLegacy.has(name));
    if (missing.length) throw new Error(`Thiếu bảng legacy để đối chiếu: ${missing.join(', ')}. Không xóa gì.`);

    const verified = {};
    for (const [source, target] of TABLES) {
      const old = await request().query(`SELECT COUNT_BIG(*) AS total FROM dbo.legacy_${source}`);
      const fresh = await request().query(NEW_COUNT_QUERIES[source]);
      const oldCount = Number(old.recordset[0].total);
      const newCount = Number(fresh.recordset[0].total);
      if (oldCount !== newCount) throw new Error(`Đối chiếu ${source} thất bại (${oldCount} bản ghi cũ, ${newCount} bản ghi mới); không xóa bảng lưu tạm.`);
      verified[source] = { bangTiengViet: target, soBanGhi: newCount };
    }

    for (const name of DROP_ORDER) await request().query(`DROP TABLE dbo.[${name}]`);
    await transaction.commit();
    console.log(JSON.stringify({ database: TARGET_DATABASE, status: 'legacy_tables_removed_after_all_count_checks', verified }, null, 2));
  } catch (error) {
    try { await transaction.rollback(); } catch { /* SQL Server may have already rolled back. */ }
    throw error;
  } finally {
    await pool.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Không dọn được bảng cũ: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main };
