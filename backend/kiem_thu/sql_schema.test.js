const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const schemaPath = path.join(__dirname, '..', 'ensure_schema.js');
const ddlPath = path.join(__dirname, '..', 'sql-schema.sql');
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

test('fresh SQL schema uses Vietnamese base tables and keeps AI training data separate', () => {
  for (const name of [
    'nguoi_dung', 'khu_vuc', 'linh_kien', 'cau_hinh', 'canh_bao_gia',
    'gia_thi_truong', 'hoi_thoai_tin_nhan', 'ket_qua_quet', 'thong_bao',
    'yeu_cau_ho_tro', 'vi_du_tu_van_ai', 'tham_khao_linh_kien_ai', 'du_lieu_huan_luyen_ai'
  ]) assert.match(ddlSource, new RegExp(`CREATE TABLE dbo\\.${name}\\s*\\(`, 'i'));
  assert.match(ddlSource, /CREATE VIEW dbo\.ai_external_parts_reference/i);
  assert.match(ddlSource, /CREATE VIEW dbo\.ai_training_examples/i);
  assert.match(ddlSource, /ISJSON\(thong_so_json\)/i);
  assert.match(ddlSource, /ISJSON\(nguon_goc_json\)/i);
  assert.equal((ddlSource.match(/CREATE TABLE dbo\./gi) || []).length, 13);
  assert.doesNotMatch(ddlSource, /CREATE TABLE dbo\.(?:users|products|market_history|messages|scans)\b/i);
});

test('runtime startup validates the translated schema and does not recreate legacy tables', () => {
  assert.match(runtimeSchemaSource, /dbo\.nguoi_dung/);
  assert.match(runtimeSchemaSource, /dbo\.ket_qua_quet/);
  assert.doesNotMatch(runtimeSchemaSource, /CREATE TABLE dbo\.(?:users|products|market_history|messages|scans)\b/i);
  assert.match(schemaSource, /--target=/);
});

test('schema migration preserves the verified target guard and table consolidation', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'migrate_schema_tieng_viet.js'), 'utf8');
  assert.match(migration, /TARGET_DATABASE = 'PCBuildLocal'/);
  assert.match(migration, /--target=/);
  assert.match(migration, /INSERT INTO dbo\.hoi_thoai_tin_nhan/);
  assert.match(migration, /FOR JSON PATH/);
  assert.match(migration, /rowsPreserved/);
});
