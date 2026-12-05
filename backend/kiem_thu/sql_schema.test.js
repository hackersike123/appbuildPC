const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const schemaPath = path.join(__dirname, '..', 'ensure_schema.js');
const runtimeSchemaPath = path.join(__dirname, '..', 'kho_sql', 'ket_noi.js');
const notificationsPath = path.join(__dirname, '..', 'kho_sql', 'canh_bao_gia.js');
const schemaSource = fs.readFileSync(schemaPath, 'utf8');
const runtimeSchemaSource = fs.readFileSync(runtimeSchemaPath, 'utf8');
const notificationsSource = fs.readFileSync(notificationsPath, 'utf8');

test('notification read column is escaped in fresh SQL schema', () => {
  assert.match(schemaSource, /\[read\]\s+BIT\s+NOT\s+NULL/i);
});

test('mark-notifications-read query escapes the SQL read identifier', () => {
  assert.match(notificationsSource, /SET\s+\[read\]\s*=\s*1/i);
});

test('runtime and bootstrap SQL schemas keep external references separate from training examples', () => {
  for (const source of [schemaSource, runtimeSchemaSource]) {
    assert.match(source, /CREATE TABLE dbo\.ai_external_parts_reference/i);
    assert.match(source, /CREATE TABLE dbo\.ai_training_examples/i);
    assert.match(source, /sourceUrl\s+NVARCHAR\(1000\)/i);
    assert.match(source, /contentHash\s+CHAR\(64\)/i);
    assert.match(source, /ISJSON\(specsJson\)/i);
  }
});
