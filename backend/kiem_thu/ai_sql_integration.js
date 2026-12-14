// Read-only SQL/AI prompt integration check; model inference is stubbed locally.
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });
const corpusImporter = require('../import_ai_training_data');
const { REFERENCES: expectedRetailReferences, CHECKED_ON: retailCheckedOn } = require('../migrate_retail_references');
const { manifest, rawRecords, examples, recordsById } = corpusImporter.loadSourceData();

const target = String(process.env.MSSQL_DATABASE || '');
if (!['PCBuildLocal', 'PCBuildLocal_AIDataTest'].includes(target)) {
  throw new Error(`Refusing SQL integration target: ${target || '(empty)'}`);
}
process.env.LM_STUDIO_URL = 'http://127.0.0.1:1/v1';
process.env.LM_STUDIO_TIMEOUT_MS = '5000';
const expectedSftSample = examples[0];

const sqlModels = require('../kho_sql');
const { getPool, sql } = require('../kho_sql/ket_noi');
const handleAiRoutes = require('../duong_dan_api/tu_van_ai');
let activePool = null;

function createMockResponse() {
  return {
    statusCode: null,
    headers: null,
    body: null,
    writableEnded: false,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
    },
    end(body) {
      this.body = body ? JSON.parse(body) : null;
      this.writableEnded = true;
    },
  };
}

async function main() {
  const pool = await getPool();
  activePool = pool;
  const counts = await pool.request()
    .input('referenceDataset', sql.NVarChar(64), 'open_parts_2026_v1')
    .input('trainingDataset', sql.NVarChar(64), 'pc_external_parts_sft_2026')
    .query(`
      SELECT (SELECT COUNT_BIG(*) FROM dbo.ai_external_parts_reference WHERE datasetName=@referenceDataset AND enabled=1) AS reference_count,
             (SELECT COUNT_BIG(*) FROM dbo.ai_training_examples WHERE datasetName=@trainingDataset AND enabled=1) AS training_count,
             (SELECT COUNT_BIG(*) FROM dbo.products) AS products_count,
             (SELECT COUNT_BIG(*) FROM dbo.market) AS market_count;
      SELECT sourceDataset, COUNT_BIG(*) AS row_count
      FROM dbo.ai_external_parts_reference WHERE datasetName=@referenceDataset AND enabled=1
      GROUP BY sourceDataset;
      SELECT category, COUNT_BIG(*) AS row_count
      FROM dbo.ai_external_parts_reference WHERE datasetName=@referenceDataset AND enabled=1
      GROUP BY category;
      SELECT COUNT(DISTINCT ordinal) AS unique_ordinals, MIN(ordinal) AS min_ordinal, MAX(ordinal) AS max_ordinal
      FROM dbo.ai_training_examples WHERE datasetName=@trainingDataset AND enabled=1;
    `);
  const countRow = counts.recordset[0];
  assert.equal(Number(countRow.reference_count), 45525, 'SQL reference row count');
  assert.equal(Number(countRow.training_count), 2000, 'SQL training example row count');
  const bySource = Object.fromEntries(counts.recordsets[1].map((row) => [row.sourceDataset, Number(row.row_count)]));
  const byCategory = Object.fromEntries(counts.recordsets[2].map((row) => [row.category, Number(row.row_count)]));
  assert.deepEqual(bySource, manifest.records.by_source, 'SQL source provenance distribution');
  assert.deepEqual(byCategory, manifest.records.all_sources_by_category, 'SQL category distribution');
  assert.equal(Number(counts.recordsets[3][0].unique_ordinals), 2000, 'SFT ordinal uniqueness');
  assert.equal(Number(counts.recordsets[3][0].min_ordinal), 0, 'SFT first ordinal');
  assert.equal(Number(counts.recordsets[3][0].max_ordinal), 1999, 'SFT last ordinal');

  const referenceRows = await pool.request()
    .input('referenceDataset', sql.NVarChar(64), 'open_parts_2026_v1')
    .query(`SELECT id, category, name, specsJson, sourceDataset, sourceUrl, sourceCommit,
              CONVERT(varchar(10), snapshotDate, 23) AS snapshotDate,
              CONVERT(varchar(10), lastVerified, 23) AS lastVerified, license, contentHash
            FROM dbo.ai_external_parts_reference
            WHERE datasetName=@referenceDataset AND enabled=1;`);
  const referenceById = new Map(referenceRows.recordset.map((row) => [row.id, row]));
  assert.equal(referenceById.size, referenceRows.recordset.length, 'SQL reference IDs should be unique');
  assert.equal(referenceRows.recordset.length, rawRecords.length, 'SQL reference row count must equal the pinned source');
  for (const record of rawRecords) {
    const expected = corpusImporter.toReferenceRow(record);
    const actual = referenceById.get(expected.id);
    assert.ok(actual, `SQL reference should contain ${expected.id}`);
    assert.equal(actual.contentHash, expected.contentHash, `SQL reference content hash: ${expected.id}`);
    assert.equal(actual.category, expected.category, `SQL reference category: ${expected.id}`);
    assert.equal(actual.name, expected.name, `SQL reference name: ${expected.id}`);
    assert.equal(actual.specsJson, expected.specsJson, `SQL reference specs: ${expected.id}`);
    assert.equal(actual.sourceDataset, expected.sourceDataset, `SQL reference source dataset: ${expected.id}`);
    assert.equal(actual.sourceUrl ?? null, expected.sourceUrl, `SQL reference source URL: ${expected.id}`);
    assert.equal(actual.sourceCommit, expected.sourceCommit, `SQL reference source commit: ${expected.id}`);
    assert.equal(actual.snapshotDate, record.provenance.snapshot_date, `SQL reference snapshot date: ${expected.id}`);
    assert.equal(actual.lastVerified ?? null, record.provenance.last_verified || null, `SQL reference verification date: ${expected.id}`);
    assert.equal(actual.license, expected.license, `SQL reference license: ${expected.id}`);
  }
  assert.equal(referenceById.size, rawRecords.length, 'SQL references should have no extra rows');

  const trainingRows = await pool.request()
    .input('trainingDataset', sql.NVarChar(64), 'pc_external_parts_sft_2026')
    .query(`SELECT id, ordinal, category, userPrompt, assistantResponse, sourceDataset, sourceUrl,
              provenanceJson, contentHash
            FROM dbo.ai_training_examples
            WHERE datasetName=@trainingDataset AND enabled=1;`);
  const trainingById = new Map(trainingRows.recordset.map((row) => [row.id, row]));
  assert.equal(trainingById.size, trainingRows.recordset.length, 'SQL SFT IDs should be unique');
  assert.equal(trainingRows.recordset.length, examples.length, 'SQL SFT row count must equal the pinned source');
  for (const [ordinal, example] of examples.entries()) {
    const expected = corpusImporter.toTrainingExampleRow(example, recordsById.get(example.record_id), ordinal);
    const actual = trainingById.get(expected.id);
    assert.ok(actual, `SQL training example should contain ${expected.id}`);
    assert.equal(actual.contentHash, expected.contentHash, `SQL training content hash: ${expected.id}`);
    assert.equal(Number(actual.ordinal), expected.ordinal, `SQL training ordinal: ${expected.id}`);
    assert.equal(actual.category, expected.category, `SQL training category: ${expected.id}`);
    assert.equal(actual.userPrompt, expected.userPrompt, `SQL training prompt: ${expected.id}`);
    assert.equal(actual.assistantResponse, expected.assistantResponse, `SQL training response: ${expected.id}`);
    assert.equal(actual.sourceDataset, expected.sourceDataset, `SQL training source dataset: ${expected.id}`);
    assert.equal(actual.sourceUrl ?? null, expected.sourceUrl, `SQL training source URL: ${expected.id}`);
    assert.equal(actual.provenanceJson, expected.provenanceJson, `SQL training provenance: ${expected.id}`);
  }
  assert.equal(trainingById.size, examples.length, 'SQL training examples should have no extra rows');

  const productRows = await pool.request().query(`
    SELECT id, CAST(price AS BIGINT) AS price, CAST(power AS INT) AS power,
      CAST(retailReferencePrice AS BIGINT) AS retailReferencePrice,
      retailReferenceUrl, CONVERT(varchar(10), retailReferenceCheckedOn, 23) AS retailReferenceCheckedOn,
      retailReferenceAvailability, retailReferenceMatch
    FROM dbo.products;
  `);
  const productById = new Map(productRows.recordset.map((row) => [row.id, row]));
  assert.equal(productById.size, productRows.recordset.length, 'SQL product IDs should be unique');
  assert.equal(productRows.recordset.length, expectedRetailReferences.length, 'SQL catalog must match the audited product count');
  assert.equal(Number(productById.get('gpu-4060-msi')?.power), 120, 'MSI RTX 4060 power stores the manufacturer upper bound for load estimates');
  for (const expected of expectedRetailReferences) {
    const actual = productById.get(expected.id);
    assert.ok(actual, `SQL catalog should contain ${expected.id}`);
    assert.equal(actual.retailReferencePrice === null ? null : Number(actual.retailReferencePrice), expected.price, `retail quote price: ${expected.id}`);
    assert.equal(actual.retailReferenceUrl, expected.url, `retail quote source URL: ${expected.id}`);
    assert.equal(actual.retailReferenceCheckedOn, retailCheckedOn, `retail quote check date: ${expected.id}`);
    assert.equal(actual.retailReferenceAvailability, expected.availability, `retail quote availability: ${expected.id}`);
    assert.equal(actual.retailReferenceMatch, expected.match, `retail quote SKU match: ${expected.id}`);
    if (expected.price !== null) {
      assert.equal(Number(actual.price), expected.catalogPrice ?? expected.price, `catalog estimate: ${expected.id}`);
    }
  }
  assert.equal(productById.size, expectedRetailReferences.length, 'SQL catalog should have no extra products');

  const sftSampleResult = await pool.request()
    .input('trainingDataset', sql.NVarChar(64), 'pc_external_parts_sft_2026')
    .query(`SELECT TOP(1) id,ordinal,userPrompt,assistantResponse,sourceDataset,sourceUrl,provenanceJson
            FROM dbo.ai_training_examples WHERE datasetName=@trainingDataset AND enabled=1 ORDER BY ordinal;`);
  const sftSample = sftSampleResult.recordset[0];
  assert.ok(sftSample, 'SQL should return a training example');
  assert.equal(sftSample.id, expectedSftSample.record_id);
  assert.equal(Number(sftSample.ordinal), 0);
  assert.equal(sftSample.userPrompt, expectedSftSample.messages.find((message) => message.role === 'user').content);
  assert.equal(sftSample.assistantResponse, expectedSftSample.messages.find((message) => message.role === 'assistant').content);
  assert.equal(sftSample.sourceDataset, expectedSftSample.provenance.source_dataset);
  assert.equal(sftSample.sourceUrl, expectedSftSample.provenance.source_url || null);
  assert.deepEqual(JSON.parse(sftSample.provenanceJson), expectedSftSample.provenance);

  const question = 'Theo bộ dữ liệu tham khảo tĩnh trong SQL, AMD Ryzen 7 7700X dùng socket nào?';
  const references = await sqlModels.searchExternalPartReferences(question, 4);
  const reference = references.find((row) => row.name === 'AMD Ryzen 7 7700X');
  assert.ok(reference, 'runtime SQL search should find the 7700X reference');
  assert.equal(JSON.parse(reference.specsJson).socket, 'AM5');
  assert.equal(reference.sourceDataset, 'iBlessi/pc-builder-parts');

  const originalFetch = global.fetch;
  const originalMethods = {
    listProducts: sqlModels.listProducts,
    listAiPcExamples: sqlModels.listAiPcExamples,
    listBuildsByUser: sqlModels.listBuildsByUser,
  };
  let outgoing;
  let completionCalls = 0;
  global.fetch = async (_url, options = {}) => {
    completionCalls++;
    outgoing = JSON.parse(options.body || '{}');
    return new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: 'Bản ghi tham khảo tĩnh trong SQL ghi socket là AM5.' } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  sqlModels.listProducts = async () => [];
  sqlModels.listAiPcExamples = async () => [];
  sqlModels.listBuildsByUser = async () => [];

  try {
    const response = createMockResponse();
    await handleAiRoutes({
      req: {},
      res: response,
      method: 'POST',
      parts: ['api', 'v1', 'ai', 'chat'],
      body: { messages: [{ role: 'user', content: question }] },
      user: { id: 'sql-integration-test', areaId: 'hcm' },
    });
    assert.equal(response.statusCode, 200, 'AI route should complete with a stubbed local model');
    assert.equal(completionCalls, 1, 'a normal answer should not trigger an unnecessary expert-review retry');
    const systemPrompt = outgoing?.messages?.find((message) => message.role === 'system')?.content || '';
    assert.match(systemPrompt, /AMD Ryzen 7 7700X/);
    assert.match(systemPrompt, /AM5/);
    assert.match(systemPrompt, /iBlessi\/pc-builder-parts/);
    assert.ok(reference.sourceUrl && systemPrompt.includes(reference.sourceUrl), 'prompt should retain the SQL source URL');
    assert.ok(reference.sourceCommit && systemPrompt.includes(reference.sourceCommit), 'prompt should retain the pinned SQL source commit');
    assert.ok(systemPrompt.includes(new Date(reference.snapshotDate).toISOString().slice(0, 10)), 'prompt should retain the SQL snapshot date');
    assert.match(systemPrompt, /CC BY 4\.0/);
    assert.match(systemPrompt, /không phải catalog vận hành/i);
    assert.match(response.body.choices[0].message.content, /AM5/);
  } finally {
    global.fetch = originalFetch;
    sqlModels.listProducts = originalMethods.listProducts;
    sqlModels.listAiPcExamples = originalMethods.listAiPcExamples;
    sqlModels.listBuildsByUser = originalMethods.listBuildsByUser;
  }

  console.log(JSON.stringify({
    server: String((await pool.request().query('SELECT @@SERVERNAME AS name;')).recordset[0].name),
    database: target,
    referenceRowsReadFromSql: Number(countRow.reference_count),
    referenceRowsComparedFieldByField: referenceById.size,
    trainingRowsReadFromSql: Number(countRow.training_count),
    trainingRowsComparedFieldByField: trainingById.size,
    retailReferenceRowsCompared: productById.size,
    sourceCounts: bySource,
    categoryCounts: byCategory,
    liveCatalogProductCount: Number(countRow.products_count),
    liveMarketPriceCount: Number(countRow.market_count),
    runtimeSearch: { name: reference.name, category: reference.category, socket: JSON.parse(reference.specsJson).socket },
    trainingSample: { id: sftSample.id, sourceDataset: sftSample.sourceDataset },
    aiPromptContainsSqlReference: true,
    lmStudioInference: 'stubbed; request body inspected, no model call made',
  }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ errorCode: error.code, errorNumber: error.number, message: error.message }));
  process.exitCode = 1;
}).finally(async () => {
  if (activePool) await activePool.close();
});
