const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const schemaPath = path.join(__dirname, '..', 'ensure_schema.js');
const ddlPath = path.join(__dirname, '..', 'sql-schema.sql');
const legacyDdlPath = path.join(__dirname, '..', 'sql-schema-legacy.sql');
const runtimeSchemaPath = path.join(__dirname, '..', 'kho_sql', 'ket_noi.js');
const notificationsPath = path.join(__dirname, '..', 'kho_sql', 'canh_bao_gia.js');
const schemaSource = fs.readFileSync(schemaPath, 'utf8');
const ddlSource = fs.readFileSync(ddlPath, 'utf8');
const runtimeSchemaSource = fs.readFileSync(runtimeSchemaPath, 'utf8');
const notificationsSource = fs.readFileSync(notificationsPath, 'utf8');

test('Vietnamese SQL schema keeps the notification read flag escaped in its API view', () => {
  assert.match(ddlSource, /da_doc\s+AS\s+\[read\]/i);
});

test('mark-notifications-read query escapes the SQL read identifier', () => {
  assert.match(notificationsSource, /SET\s+\[read\]\s*=\s*1/i);
});

test('fresh SQL schema compacts the database to thirteen physical tables', () => {
  const tables = [...ddlSource.matchAll(/CREATE TABLE dbo\.([a-z_]+)\s*\(/gi)].map((match) => match[1]);
  assert.deepEqual(tables, [
    'nguoi_dung', 'linh_kien', 'cau_hinh', 'su_kien_nguoi_dung', 'gia_thi_truong',
    'hoi_thoai_tin_nhan', 'ket_qua_quet', 'du_lieu_ai', 'noi_dung', 'anh_tin_dang',
    'de_nghi', 'tuong_tac', 'bao_cao_noi_dung',
  ]);
  assert.equal((ddlSource.match(/CREATE VIEW dbo\./gi) || []).length, 30);
  for (const name of ['ai_external_parts_reference', 'ai_training_examples', 'tin_dang', 'noi_dung_cong_dong', 'tin_nhan_trao_doi', 'chia_se_cau_hinh']) {
    assert.match(ddlSource, new RegExp(`CREATE VIEW dbo\\.${name}\\b`, 'i'));
  }
  assert.match(ddlSource, /loai_du_lieu NVARCHAR\(16\) NOT NULL/i);
  assert.match(ddlSource, /tin_nhan_json NVARCHAR\(MAX\)/i);
  assert.match(ddlSource, /lich_su_json NVARCHAR\(MAX\)/i);
  assert.match(ddlSource, /chia_se_json NVARCHAR\(MAX\)/i);
  assert.doesNotMatch(ddlSource, /CREATE TABLE dbo\.(?:khu_vuc|canh_bao_gia|thong_bao|yeu_cau_ho_tro|vi_du_tu_van_ai|tham_khao_linh_kien_ai|du_lieu_huan_luyen_ai|tin_dang|tin_nhan_trao_doi|noi_dung_cong_dong|nhat_ky_dieu_phoi|chia_se_cau_hinh)\b/i);
});

test('runtime startup validates the translated schema and does not recreate legacy tables', () => {
  assert.match(runtimeSchemaSource, /dbo\.nguoi_dung/);
  assert.match(runtimeSchemaSource, /dbo\.ket_qua_quet/);
  assert.match(runtimeSchemaSource, /dbo\.su_kien_nguoi_dung/);
  assert.match(runtimeSchemaSource, /dbo\.du_lieu_ai/);
  assert.doesNotMatch(runtimeSchemaSource, /CREATE TABLE dbo\.(?:users|products|market_history|messages|scans)\b/i);
  assert.match(schemaSource, /--target=/);
});

test('runtime keeps verified Gigabyte RTX 4060 and exact board/case labels', () => {
  assert.match(runtimeSchemaSource, /UPDATE dbo\.products SET length = 192[\s\S]*WHERE id = N'gpu-4060-gigabyte'/i);
  assert.match(runtimeSchemaSource, /MSI B650M Gaming Plus WiFi/i);
  assert.match(runtimeSchemaSource, /NZXT H5 Flow \(2022\)/i);
});

test('demo seed does not invent market prices or historical quotes', () => {
  const demoSeedSource = fs.readFileSync(path.join(__dirname, '..', 'seed_demo_data.js'), 'utf8');
  assert.doesNotMatch(demoSeedSource, /INSERT\s+INTO\s+dbo\.gia_thi_truong/i);
  assert.doesNotMatch(demoSeedSource, /historicalDates|historyRows\.push/i);
  assert.match(demoSeedSource, /marketHistoryRows:0/);
});

test('legacy language migration remains isolated from the current compact schema', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'migrate_schema_tieng_viet.js'), 'utf8');
  assert.ok(fs.existsSync(legacyDdlPath));
  assert.match(migration, /TARGET_DATABASE = 'PCBuildLocal'/);
  assert.match(migration, /--target=/);
  assert.match(migration, /sql-schema-legacy\.sql/);
  assert.match(migration, /INSERT INTO dbo\.hoi_thoai_tin_nhan/);
  assert.match(migration, /FOR JSON PATH/);
  assert.match(migration, /rowsPreserved/);
});

test('compact migration requires explicit target, keeps a rollback dry-run and checksummed backup', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'migrate_compact_schema.js'), 'utf8');
  assert.match(migration, /TARGET = 'PCBuildLocal'/);
  assert.match(migration, /--dry-run/);
  assert.match(migration, /--apply/);
  assert.match(migration, /BACKUP DATABASE \[PCBuildLocal\]/);
  assert.match(migration, /WITH COPY_ONLY, COMPRESSION, CHECKSUM/);
  assert.match(migration, /backup_finish_date/);
  assert.match(migration, /await transaction\.rollback\(\)/);
  assert.match(migration, /physicalTables: 13/);
  assert.match(migration, /--cleanup-backup/);
});

test('schema inventories ignore the optional empty SSMS diagram support table', () => {
  const permissionSource = fs.readFileSync(path.join(__dirname, '..', 'configure_runtime_permissions.js'), 'utf8');
  const retailSource = fs.readFileSync(path.join(__dirname, '..', 'migrate_retail_references.js'), 'utf8');
  const compactSource = fs.readFileSync(path.join(__dirname, '..', 'migrate_compact_schema.js'), 'utf8');
  const capSource = fs.readFileSync(path.join(__dirname, '..', 'cap_ai_table_rows.js'), 'utf8');
  const seedSource = fs.readFileSync(path.join(__dirname, '..', 'seed_demo_data.js'), 'utf8');
  for (const source of [permissionSource, retailSource, compactSource, capSource, seedSource, schemaSource]) {
    assert.match(source, /name\s*<>\s*N'sysdiagrams'/i);
  }
});
