const assert = require('node:assert/strict');
const test = require('node:test');

const {
  PHYSICAL_TABLES,
  parseArgs,
  validateBaseline,
  assertVerifiedBackupPath,
} = require('../cap_ai_table_rows');

function baseline(overrides = {}) {
  const groups = [
    { type: 'example', dataset: 'runtime', count: 8 },
    { type: 'reference', dataset: 'open_parts_2026_v1', count: 7992 },
    { type: 'training', dataset: 'pc_external_parts_sft_2026', count: 2000 },
  ];
  return {
    inventory: PHYSICAL_TABLES,
    groups,
    totalRows: 10000,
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

test('offline source inventory can be pruned while retaining only approved runtime examples', () => {
  const source = { rawRecords: { length: 45525 }, examples: { length: 2000 } };
  assert.deepEqual(validateBaseline(baseline(), source), {
    referenceRows: 7992,
    trainingRows: 2000,
    exampleRows: 8,
  });
});

test('runtime AI table remains valid after all offline corpus rows are removed', () => {
  const clean = baseline({
    groups: [{ type: 'example', dataset: 'runtime', count: 8 }],
    totalRows: 8,
  });
  assert.deepEqual(validateBaseline(clean, { rawRecords: { length: 45525 }, examples: { length: 2000 } }), {
    referenceRows: 0,
    trainingRows: 0,
    exampleRows: 8,
  });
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

test('runtime cleanup refuses partial offline training snapshots or missing examples', () => {
  const source = { rawRecords: { length: 45525 }, examples: { length: 2000 } };
  assert.throws(() => validateBaseline(baseline({
    groups: [
      { type: 'example', dataset: 'runtime', count: 8 },
      { type: 'training', dataset: 'pc_external_parts_sft_2026', count: 1999 },
    ],
    totalRows: 2007,
  }), source), /neither empty nor the complete/i);
  assert.throws(() => validateBaseline(baseline({
    groups: [{ type: 'example', dataset: 'runtime', count: 7 }],
    totalRows: 7,
  }), source), /approved baseline/i);
});
