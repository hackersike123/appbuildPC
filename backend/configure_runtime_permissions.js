// Replace the app login's db_owner membership with runtime-only data permissions.
const dotenvResult = require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });
const runtimeCredentials = dotenvResult.parsed || {};

const sql = require('mssql');

const TARGET = 'PCBuildLocal';
const APP_USER = 'pcbuild_app';
const ROLE = 'pcbuild_runtime';
const WRITABLE_TABLES = [
  'nguoi_dung', 'cau_hinh', 'su_kien_nguoi_dung', 'gia_thi_truong',
  'hoi_thoai_tin_nhan', 'ket_qua_quet', 'du_lieu_ai', 'noi_dung',
  'anh_tin_dang', 'de_nghi', 'tuong_tac', 'bao_cao_noi_dung',
];
const WRITABLE_VIEWS = [
  { name: 'users', grant: 'INSERT, UPDATE' },
  { name: 'builds', grant: 'INSERT, UPDATE, DELETE' },
  { name: 'alerts', grant: 'INSERT, UPDATE, DELETE' },
  { name: 'notifications', grant: 'UPDATE' },
  { name: 'scans', grant: 'DELETE' },
];

function mode() {
  if (!process.argv.includes(`--target=${TARGET}`) || process.env.MSSQL_DATABASE !== TARGET) {
    throw new Error(`Từ chối chạy. Cần --target=${TARGET} và cấu hình backend/.env trỏ đúng database.`);
  }
  const selected = ['--dry-run', '--apply'].filter((flag) => process.argv.includes(flag));
  if (selected.length !== 1) throw new Error('Chọn đúng một chế độ: --dry-run hoặc --apply.');
  return selected[0];
}

function config(credentials = {}) {
  return {
    server: process.env.MSSQL_SERVER,
    port: Number(process.env.MSSQL_PORT),
    user: credentials.user || process.env.MSSQL_USER,
    password: credentials.password || process.env.MSSQL_PASSWORD,
    database: process.env.MSSQL_DATABASE,
    options: {
      encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
      trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true',
    },
    connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 10000),
    requestTimeout: Number(process.env.MSSQL_REQUEST_TIMEOUT || 30000),
  };
}

async function getState(pool) {
  const result = await pool.request().input('appUser', sql.NVarChar(128), APP_USER).query(`
    SELECT DB_NAME() AS databaseName, USER_NAME() AS executingUser,
      DATABASE_PRINCIPAL_ID(@appUser) AS appPrincipalId,
      (SELECT COUNT(*) FROM sys.database_role_members drm
        JOIN sys.database_principals member ON member.principal_id=drm.member_principal_id
        JOIN sys.database_principals role ON role.principal_id=drm.role_principal_id
        WHERE member.name=@appUser AND role.name=N'db_owner') AS dbOwnerMembership,
      (SELECT COUNT(*) FROM sys.database_role_members drm
        JOIN sys.database_principals member ON member.principal_id=drm.member_principal_id
        JOIN sys.database_principals role ON role.principal_id=drm.role_principal_id
        WHERE member.name=@appUser AND role.name=N'${ROLE}') AS runtimeRoleMembership,
      (SELECT COUNT(*) FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND is_ms_shipped=0 AND name<>N'sysdiagrams') AS physicalTables,
      (SELECT COUNT(*) FROM sys.views WHERE schema_id=SCHEMA_ID(N'dbo')) AS views;
  `);
  const state = result.recordset[0];
  if (state.databaseName !== TARGET || Number(state.appPrincipalId) <= 0 || Number(state.physicalTables) !== 13 || Number(state.views) !== 30) {
    throw new Error('Database, login hoặc schema không khớp kiểm kê; không thay đổi quyền.');
  }
  return state;
}

async function applyPermissions(pool) {
  const transaction = new sql.Transaction(pool);
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const roleExists = await transaction.request().input('role', sql.NVarChar(128), ROLE)
      .query('SELECT DATABASE_PRINCIPAL_ID(@role) AS principalId;');
    if (!roleExists.recordset[0].principalId) {
      await transaction.request().query(`CREATE ROLE [${ROLE}] AUTHORIZATION [dbo];`);
    }
    await transaction.request().query(`
      GRANT SELECT ON SCHEMA::dbo TO [${ROLE}];
      ${WRITABLE_TABLES.map((name) => `GRANT INSERT, UPDATE, DELETE ON OBJECT::dbo.[${name}] TO [${ROLE}];`).join('\n      ')}
      GRANT UPDATE (recommendedPsuW, recommendedPsuSource, length, name) ON OBJECT::dbo.products TO [${ROLE}];
      ${WRITABLE_VIEWS.map(({ name, grant }) => `GRANT ${grant} ON OBJECT::dbo.[${name}] TO [${ROLE}];`).join('\n      ')}
      IF NOT EXISTS (
        SELECT 1 FROM sys.database_role_members drm
        JOIN sys.database_principals member ON member.principal_id=drm.member_principal_id
        JOIN sys.database_principals role ON role.principal_id=drm.role_principal_id
        WHERE member.name=N'${APP_USER}' AND role.name=N'${ROLE}'
      ) ALTER ROLE [${ROLE}] ADD MEMBER [${APP_USER}];
      IF EXISTS (
        SELECT 1 FROM sys.database_role_members drm
        JOIN sys.database_principals member ON member.principal_id=drm.member_principal_id
        JOIN sys.database_principals role ON role.principal_id=drm.role_principal_id
        WHERE member.name=N'${APP_USER}' AND role.name=N'db_owner'
      ) ALTER ROLE [db_owner] DROP MEMBER [${APP_USER}];
      IF EXISTS (
        SELECT 1 FROM sys.database_role_members drm
        JOIN sys.database_principals member ON member.principal_id=drm.member_principal_id
        JOIN sys.database_principals role ON role.principal_id=drm.role_principal_id
        WHERE member.name=N'${APP_USER}' AND role.name=N'db_ddladmin'
      ) ALTER ROLE [db_ddladmin] DROP MEMBER [${APP_USER}];
    `);
    await transaction.commit();
  } catch (error) {
    try { await transaction.rollback(); } catch (rollbackError) { error.rollbackError = rollbackError.message; }
    throw error;
  }
}

async function main() {
  const selectedMode = mode();
  if (selectedMode === '--apply' && (runtimeCredentials.MSSQL_USER !== APP_USER || !runtimeCredentials.MSSQL_PASSWORD)) {
    throw new Error('backend/.env phải giữ cấu hình runtime pcbuild_app để kiểm tra lại quyền sau khi áp dụng bằng tài khoản quản trị.');
  }
  let pool = await sql.connect(config());
  try {
    const before = await getState(pool);
    console.log(JSON.stringify({ mode: selectedMode.slice(2), target: TARGET, appUser: APP_USER, executingUser: before.executingUser, currentDbOwner: Boolean(Number(before.dbOwnerMembership)), currentRuntimeRole: Boolean(Number(before.runtimeRoleMembership)), physicalTables: Number(before.physicalTables), views: Number(before.views) }));
    if (selectedMode === '--dry-run') return;
    await applyPermissions(pool);
    await pool.close();
    pool = await sql.connect(config({ user: runtimeCredentials.MSSQL_USER, password: runtimeCredentials.MSSQL_PASSWORD }));
    const result = await pool.request().query(`
      SELECT USER_NAME() AS databaseUser,
        IS_MEMBER(N'${ROLE}') AS runtimeRole,
        IS_MEMBER(N'db_owner') AS dbOwner,
        HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'CONTROL') AS controlDatabase,
        HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'ALTER ANY ROLE') AS alterAnyRole,
        HAS_PERMS_BY_NAME(NULL,NULL,N'CREATE ANY DATABASE') AS createAnyDatabase,
        HAS_PERMS_BY_NAME(N'dbo.linh_kien',N'OBJECT',N'ALTER') AS alterCatalog,
        HAS_PERMS_BY_NAME(N'dbo.linh_kien',N'OBJECT',N'UPDATE') AS updateCatalogDirect,
        (SELECT COUNT(*) FROM dbo.products) AS readableProducts,
        (SELECT COUNT(*) FROM dbo.market) AS readableMarket;
    `);
    const verified = result.recordset[0];
    if (verified.databaseUser !== APP_USER || Number(verified.runtimeRole) !== 1 || Number(verified.dbOwner) !== 0 ||
        Number(verified.controlDatabase) !== 0 || Number(verified.alterAnyRole) !== 0 || Number(verified.createAnyDatabase) !== 0 ||
        Number(verified.alterCatalog) !== 0 || Number(verified.updateCatalogDirect) !== 0 || Number(verified.readableProducts) !== 17) {
      throw new Error(`Quyền sau thay đổi không đạt kiểm tra: ${JSON.stringify(verified)}`);
    }
    console.log(JSON.stringify({ applied: true, ...verified }));
  } finally {
    if (pool.connected) await pool.close();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ code: error.code, number: error.number, message: error.message, rollbackError: error.rollbackError }));
  process.exitCode = 1;
});
