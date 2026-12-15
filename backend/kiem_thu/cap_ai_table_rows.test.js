const assert = require('node:assert/strict');
const test = require('node:test');

const {
  PHYSICAL_TABLES,
  parseArgs,
  validateBaseline,
  assertReferenceCountMatches,
  assertVerifiedBackupPath,
} = require('../cap_ai_table_rows');

function baseline(overrides = {}) {
  const groups = [
    { type: 'example', dataset: 'runtime', count: 8 },
    { type: 'reference', dataset: 'open_parts_2026_v1', count: 45525 },
    { type: 'training', dataset: 'pc_external_parts_sft_2026', count: 2000 },
  ];
  return {
    inventory: PHYSICAL_TABLES,
    groups,
    totalRows: 47533,
    ...overrides,
  };
}

test('table cap maintenance is restricted to the explicitly approved primary database', () => {
  assert.deepEqual(parseArgs(['--target', 'PCBuildLocal']), {
    target: 'PCBuildLocal',
    verifiedBackupPath: null,
    apply: false,
  });
  assert.throws(() => parseArgs(['--target', 'PCBuildLocal_AIDataTest']), /restricted/i);
  assert.throws(() => parseArgs(['--target', 'master']), /restricted/i);
  assert.throws(() => parseArgs(['--target', 'PCBuildLocal', '--apply']), /verified.*backup/i);
  assert.equal(
    parseArgs(['--target', 'PCBuildLocal', '--verified-backup-path', '/var/opt/mssql/data/PCBuildLocal_snapshot.bak', '--apply']).verifiedBackupPath,
    '/var/opt/mssql/data/PCBuildLocal_snapshot.bak',
  );
  assert.throws(() => assertVerifiedBackupPath('/tmp/unverified.bak'), /verified.*backup/i);
});

test('table cap baseline reserves all training and example rows before selecting references', () => {
  const source = { rawRecords: { length: 45525 }, examples: { length: 2000 } };
  assert.equal(validateBaseline(baseline(), source), 7992);
});

test('table cap accepts only the full corpus or its deterministic retained subset', () => {
  assert.doesNotThrow(() => assertReferenceCountMatches(45525, 45525, 7992));
  assert.doesNotThrow(() => assertReferenceCountMatches(7992, 45525, 7992));
  assert.throws(() => assertReferenceCountMatches(9000, 45525, 7992), /neither the full.*nor/i);
});

test('table cap maintenance refuses unreviewed datasets and type layouts', () => {
  const source = { rawRecords: { length: 45525 }, examples: { length: 2000 } };
  const unexpected = baseline({
    groups: [
      ...baseline().groups,
      { type: 'reference', dataset: 'unreviewed', count: 1 },
    ],
    totalRows: 47534,
  });
  assert.throws(() => validateBaseline(unexpected, source), /unreviewed/i);
});
