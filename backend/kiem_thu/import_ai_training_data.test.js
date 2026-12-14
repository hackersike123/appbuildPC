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
  assertAllowedTarget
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

test('import target is restricted to the primary or isolated clone', () => {
  assert.equal(assertAllowedTarget('PCBuildLocal'), 'PCBuildLocal');
  assert.equal(assertAllowedTarget('PCBuildLocal_AIDataTest'), 'PCBuildLocal_AIDataTest');
  assert.throws(() => assertAllowedTarget('master'), /refusing/i);
});

test('stable JSON hashing is insensitive to object key order', () => {
  assert.equal(stableJson({ b: 2, a: 1 }), stableJson({ a: 1, b: 2 }));
  assert.equal(sha256Json({ b: 2, a: 1 }), sha256Json({ a: 1, b: 2 }));
});
