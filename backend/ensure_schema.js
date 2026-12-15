require('dotenv').config({ path: require('node:path').join(__dirname, '.env') });

const fs = require('node:fs');
const path = require('node:path');
const sql = require('mssql');

async function main() {
  const database = String(process.env.MSSQL_DATABASE || '');
  if (!database || !process.argv.includes(`--target=${database}`)) {
    throw new Error('Hãy xác nhận database trống bằng tham số --target=<MSSQL_DATABASE>.');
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
    if (identity.recordset[0]?.databaseName !== database) throw new Error('Database kết nối không khớp với xác nhận.');
    const objects = await pool.request().query("SELECT COUNT_BIG(*) AS total FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo') AND name<>N'sysdiagrams'");
    if (Number(objects.recordset[0].total) > 0) {
      throw new Error('Database đã có bảng; dùng migrate_schema_tieng_viet.js cho schema PCBuild cũ.');
    }

    const source = fs.readFileSync(path.join(__dirname, 'sql-schema.sql'), 'utf8');
    const batches = source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
    for (const batch of batches) await pool.request().query(batch);
    console.log(`Đã tạo schema PCBuild tiếng Việt trong database ${database} (${batches.length} bước).`);
  } finally {
    await pool.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Không tạo được schema SQL: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main };
