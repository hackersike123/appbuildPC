const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  DATASET_NAME,
  TRAINING_DATASET_NAME,
  stableJson,
  sha256Json,
  toReferenceRow,
  toTrainingExampleRow,
  decideInsert,
  assertAllowedTarget,
  MAX_AI_TABLE_ROWS,
  selectReferenceRecords,
  deleteUnretainedReferenceRows
} = require('../import_ai_training_data');

test('importer reads compact reference columns through the compatibility view', () => {
  const importer = fs.readFileSync(path.join(__dirname, '..', 'import_ai_training_data.js'), 'utf8');
  assert.match(importer, /SELECT id, category, name, specsJson, sourceDataset, sourceUrl, snapshotDate, license\s+FROM dbo\.ai_external_parts_reference/);
  assert.doesNotMatch(importer, /SELECT ma AS id, loai_linh_kien AS category[^]*FROM dbo\.ai_external_parts_reference/);
});

test('SQL reference row stores specs and source provenance separately', () => {
  const source = {
    record_id: 'tfh-example',
    category: 'cpu',
    name: 'AMD Ryzen 7 7700X',
    specs: { socket: 'AM5', cores: 8 },
    provenance: {
      source_dataset: 'iBlessi/pc-builder-parts',
      source_url: 'https://manufacturer.example/7700x',
      source_commit: 'a'.repeat(40),
      snapshot_date: '2026-10-01',
      last_verified: '2026-07-29',
      license: 'CC BY 4.0'
    }
  };
  const row = toReferenceRow(source);

  assert.equal(row.datasetName, DATASET_NAME);
  assert.equal(row.id, 'tfh-example');
  assert.equal(row.category, 'cpu');
  assert.equal(JSON.parse(row.specsJson).socket, 'AM5');
  assert.equal(row.sourceUrl, 'https://manufacturer.example/7700x');
  assert.equal(row.snapshotDate.toISOString().slice(0, 10), '2026-10-01');
  assert.equal(row.contentHash, sha256Json({ ...source, category: source.category }));
});

test('SQL SFT row preserves the exact messages and source metadata', () => {
  const example = {
    record_id: 'tfh-example',
    messages: [
      { role: 'user', content: 'Static reference context' },
      { role: 'assistant', content: 'Use SQL for live facts.' }
    ],
    provenance: { source_dataset: 'iBlessi/pc-builder-parts', source_url: 'https://example.invalid/source' }
  };
  const record = { category: 'cpu', name: 'AMD Ryzen 7 7700X' };
  const row = toTrainingExampleRow(example, record, 42);

  assert.equal(row.datasetName, TRAINING_DATASET_NAME);
  assert.equal(row.id, 'tfh-example');
  assert.equal(row.ordinal, 42);
  assert.equal(row.userPrompt, 'Static reference context');
  assert.equal(row.assistantResponse, 'Use SQL for live facts.');
  assert.equal(JSON.parse(row.provenanceJson).source_dataset, 'iBlessi/pc-builder-parts');
});

test('existing identical rows are skipped and conflicting IDs abort', () => {
  assert.equal(decideInsert('same-hash', 'same-hash'), 'skip');
  assert.equal(decideInsert(null, 'new-hash'), 'insert');
  assert.throws(() => decideInsert('old-hash', 'new-hash'), /content mismatch/i);
});

test('import target is restricted to the isolated AI test database', () => {
  assert.equal(assertAllowedTarget('PCBuildLocal_AIDataTest'), 'PCBuildLocal_AIDataTest');
  assert.throws(() => assertAllowedTarget('PCBuildLocal'), /refusing/i);
  assert.throws(() => assertAllowedTarget('master'), /refusing/i);
});

test('stable JSON hashing is insensitive to object key order', () => {
  assert.equal(stableJson({ b: 2, a: 1 }), stableJson({ a: 1, b: 2 }));
  assert.equal(sha256Json({ b: 2, a: 1 }), sha256Json({ a: 1, b: 2 }));
});

test('reference retention keeps SFT sources and verified facts, then balances the remaining category budget', () => {
  const record = (id, category, lastVerified = null) => ({
    record_id: id,
    category,
    provenance: {
      source_dataset: 'snapshot/example',
      source_commit: 'a'.repeat(40),
      source_url: 'https://example.test/dataset',
      snapshot_date: '2026-01-01',
      ...(lastVerified ? { last_verified: lastVerified } : {}),
      license: 'CC BY 4.0'
    }
  });
  const rawRecords = [
    record('a-verified', 'case', '2026-01-01'),
    record('a-sft', 'case'),
    record('a-1', 'case'),
    record('a-2', 'case'),
    record('a-3', 'case'),
    record('a-4', 'case'),
    record('b-1', 'gpu'),
    record('b-2', 'gpu'),
    record('b-3', 'gpu'),
    record('b-4', 'gpu')
  ];

  const retained = selectReferenceRecords(rawRecords, [{ record_id: 'a-sft' }], 6);
  assert.equal(retained.length, 6);
  assert.ok(retained.some((item) => item.record_id === 'a-sft'));
  assert.ok(retained.some((item) => item.record_id === 'a-verified'));
  assert.equal(retained.filter((item) => item.category === 'case').length, 4);
  assert.equal(retained.filter((item) => item.category === 'gpu').length, 2);
  assert.deepEqual(
    retained.map((item) => item.record_id),
    selectReferenceRecords(rawRecords, [{ record_id: 'a-sft' }], 6).map((item) => item.record_id),
  );
});

test('reference retention refuses to drop a training source or exceed the physical table cap', () => {
  const rawRecords = [
    { record_id: 'one', category: 'cpu', provenance: { source_dataset: 'example' } },
    { record_id: 'two', category: 'gpu', provenance: { source_dataset: 'example' } }
  ];
  assert.equal(MAX_AI_TABLE_ROWS, 10000);
  assert.throws(() => selectReferenceRecords(rawRecords, [{ record_id: 'missing' }], 1), /required retained reference is missing/i);
  assert.throws(() => selectReferenceRecords(rawRecords, [{ record_id: 'one' }, { record_id: 'two' }], 1), /exceed/i);
  assert.throws(() => selectReferenceRecords(rawRecords, [], -1), /non-negative integer/i);
});

test('SQL retention sends one unique JSON ID set in the same transaction request', async () => {
  let statement = '';
  const parameters = {};
  const transaction = {
    request() {
      return {
        input(name, _type, value) {
          parameters[name] = value;
          return this;
        },
        async query(sqlText) {
          statement = sqlText;
          return { recordsets: [[{ retained_count: 2 }], [{ deleted_count: 7 }]] };
        },
      };
    },
  };

  const result = await deleteUnretainedReferenceRows(transaction, DATASET_NAME, [
    { id: 'reference-one' },
    { record_id: 'reference-two' },
  ]);
  assert.deepEqual(JSON.parse(parameters.retainedIds), ['reference-one', 'reference-two']);
  assert.match(statement, /OPENJSON\(@retainedIds\)/);
  assert.match(statement, /DELETE d[\s\S]*FROM dbo\.du_lieu_ai/);
  assert.deepEqual(result, { retainedCount: 2, deletedCount: 7 });
  await assert.rejects(
    deleteUnretainedReferenceRows(transaction, DATASET_NAME, [{ id: 'duplicate' }, { id: 'duplicate' }]),
    /present and unique/i,
  );
});
