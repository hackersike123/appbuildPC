require('dotenv').config({ path: require('node:path').join(__dirname, '.env') });

const fs = require('node:fs');
const path = require('node:path');
const sql = require('mssql');

async function main() {
  const database = String(process.env.MSSQL_DATABASE || '');
  if (!database || !process.argv.includes(`--target=${database}`)) {
    throw new Error('Hãy xác nhận đúng database bằng tham số --target=<MSSQL_DATABASE>.');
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
    requestTimeout: Number(process.env.MSSQL_REQUEST_TIMEOUT || 30000)
  }).connect();

  try {
    const identity = await pool.request().query('SELECT DB_NAME() AS databaseName');
    if (identity.recordset[0]?.databaseName !== database) {
      throw new Error('Database kết nối không khớp với database đã xác nhận.');
    }
    const core = await pool.request().query("SELECT COUNT_BIG(*) AS total FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo') AND name IN (N'nguoi_dung', N'khu_vuc', N'linh_kien', N'cau_hinh')");
    if (Number(core.recordset[0]?.total) !== 4) {
      throw new Error('Database chưa có đủ schema PCBuild tiếng Việt; migration marketplace không chạy.');
    }
    const source = fs.readFileSync(path.join(__dirname, 'marketplace-schema.sql'), 'utf8');
    await pool.request().query(source);
    const installed = await pool.request().query("SELECT COUNT_BIG(*) AS total FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo') AND name IN (N'tin_dang', N'anh_tin_dang', N'de_nghi', N'tin_nhan_trao_doi', N'noi_dung_cong_dong', N'tuong_tac', N'bao_cao_noi_dung', N'nhat_ky_dieu_phoi', N'chia_se_cau_hinh')");
    if (Number(installed.recordset[0]?.total) !== 9) {
      throw new Error('Migration chưa tạo đủ bảng marketplace/community.');
    }
    console.log('Đã thêm schema marketplace/community dạng bổ sung; dữ liệu PCBuild hiện có được giữ nguyên.');
  } finally {
    await pool.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Không hoàn tất migration marketplace: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main };
