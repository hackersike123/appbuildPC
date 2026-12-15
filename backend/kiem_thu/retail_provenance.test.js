const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const schema = fs.readFileSync(path.join(root, 'sql-schema.sql'), 'utf8');
const productQueries = fs.readFileSync(path.join(root, 'kho_sql', 'linh_kien.js'), 'utf8');
const retailMigration = fs.readFileSync(path.join(root, 'migrate_retail_references.js'), 'utf8');
const permissionMigration = fs.readFileSync(path.join(root, 'configure_runtime_permissions.js'), 'utf8');
const catalogQuery = fs.readFileSync(path.join(root, 'duong_dan_api', 'cong_khai.js'), 'utf8');

test('retail quotes remain separate from catalog prices and market history', () => {
  for (const field of [
    'gia_tham_khao_ban_le', 'url_tham_khao_ban_le', 'ngay_kiem_tra_tham_khao_ban_le',
    'tinh_trang_tham_khao_ban_le', 'do_khop_tham_khao_ban_le',
  ]) assert.match(schema, new RegExp(`\\b${field}\\b`, 'i'));
  assert.match(schema, /retailReferencePrice/i);
  assert.match(productQueries, /p\.retailReferencePrice/i);
  assert.match(productQueries, /p\.retailReferenceUrl/i);
  assert.match(catalogQuery, /retailReferenceAvailability/i);
  assert.doesNotMatch(retailMigration, /(?:INSERT|UPDATE|DELETE|MERGE)\s+dbo\.gia_thi_truong/i);
  assert.doesNotMatch(retailMigration, /CREATE\s+TABLE\s+dbo\./i);
});

test('retail reference migration is target guarded and records all catalog products', () => {
  assert.match(retailMigration, /--target=/);
  assert.match(retailMigration, /--dry-run/);
  assert.match(retailMigration, /--verified-backup-path/);
  const references = [...retailMigration.matchAll(/\{ id: '[-a-z0-9]+'/g)];
  assert.equal(references.length, 17);
  assert.match(retailMigration, /CHECKED_ON = '2026-12-15'/);
  assert.match(retailMigration, /physicalTables\) !== 13/);
  assert.match(retailMigration, /name<>N'sysdiagrams'/i);
  assert.match(retailMigration, /id: 'cooler-ak400', price: 590000,[^\n]+availability: 'available', match: 'variant_uncertain'/);
  assert.match(retailMigration, /id: 'gpu-4060-gigabyte', price: 7999000, catalogPrice: 7999000, url: 'https:\/\/qvc\.vn\/vga-gigabyte-rtx-4060-windforce-oc-8gb-n4060wf2oc-8gd\.html', availability: 'out_of_stock', match: 'exact'/);
  assert.match(retailMigration, /id: 'ram-32-ddr5', price: 13959000, catalogPrice: 13959000,[^\n]+availability: 'available', match: 'exact'/);
  assert.match(retailMigration, /gia=COALESCE\(@catalogPrice,gia\)/);
  assert.match(retailMigration, /price <> retailReferencePrice/);
  assert.match(retailMigration, /\.input\('checkedOn', sql\.NVarChar\(10\), CHECKED_ON\)/);
  assert.match(retailMigration, /ngay_kiem_tra_tham_khao_ban_le=CONVERT\(date,@checkedOn,23\)/);
});

test('retail reference snapshot can be imported without starting a database migration', () => {
  const snapshot = require('../migrate_retail_references');
  assert.equal(snapshot.TARGET, 'PCBuildLocal');
  assert.equal(snapshot.REFERENCES.length, 17);
  assert.equal(snapshot.REFERENCES.find((item) => item.id === 'gpu-4060-gigabyte').catalogPrice, 7999000);
});

test('runtime SQL permissions exclude database ownership and catalog price writes', () => {
  assert.match(permissionMigration, /const ROLE = 'pcbuild_runtime'/);
  assert.match(permissionMigration, /CREATE ROLE \[\$\{ROLE\}\]/);
  assert.match(permissionMigration, /GRANT SELECT ON SCHEMA::dbo/);
  assert.match(permissionMigration, /GRANT UPDATE \(recommendedPsuW, recommendedPsuSource, length, name\) ON OBJECT::dbo\.products/);
  assert.match(permissionMigration, /ALTER ROLE \[db_owner\] DROP MEMBER \[\$\{APP_USER\}\]/);
  assert.doesNotMatch(permissionMigration, /ALTER ROLE \[db_owner\] ADD MEMBER/);
  assert.match(permissionMigration, /HAS_PERMS_BY_NAME\(N'dbo\.linh_kien',N'OBJECT',N'UPDATE'\)/);
});
