// Read-only SQL/AI prompt integration check; model inference is stubbed locally.
const assert = require('node:assert/strict');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });
const corpusImporter = require('../import_ai_training_data');
const { REFERENCES: expectedRetailReferences, CHECKED_ON: retailCheckedOn } = require('../migrate_retail_references');
const { rawRecords, examples } = corpusImporter.loadSourceData();

const target = String(process.env.MSSQL_DATABASE || '');
if (!['PCBuildLocal', 'PCBuildLocal_AIDataTest'].includes(target)) {
  throw new Error(`Refusing SQL integration target: ${target || '(empty)'}`);
}
process.env.LM_STUDIO_URL = 'http://127.0.0.1:1/v1';
process.env.LM_STUDIO_TIMEOUT_MS = '5000';
const sqlModels = require('../kho_sql');
const { getPool, PC_AI_EXAMPLES } = require('../kho_sql/ket_noi');
const handleAiRoutes = require('../duong_dan_api/tu_van_ai');
let activePool = null;
const PHYSICAL_TABLES = [
  'dbo.anh_tin_dang', 'dbo.bao_cao_noi_dung', 'dbo.cau_hinh', 'dbo.de_nghi',
  'dbo.du_lieu_ai', 'dbo.gia_thi_truong', 'dbo.hoi_thoai_tin_nhan', 'dbo.ket_qua_quet',
  'dbo.linh_kien', 'dbo.nguoi_dung', 'dbo.noi_dung', 'dbo.su_kien_nguoi_dung', 'dbo.tuong_tac',
];
const EXPECTED_CATALOG_FACTS = [
  { id: 'case-air-100', type: 'CASE', name: 'Montech Air 100 ARGB Black (C631CNC10003)', price: 1250000, form: 'mATX', gpuLength: 330 },
  { id: 'case-h5-flow', type: 'CASE', name: 'NZXT H5 Flow (2022)', price: 1730000, form: 'ATX', gpuLength: 365 },
  { id: 'cooler-ak400', type: 'TẢN NHIỆT', name: 'DeepCool AK400', price: 590000, socket: 'AM5' },
  { id: 'cpu-7600', type: 'CPU', name: 'AMD Ryzen 5 7600', price: 4830000, power: 65, socket: 'AM5' },
  { id: 'cpu-7800x3d', type: 'CPU', name: 'AMD Ryzen 7 7800X3D', price: 11990000, power: 120, socket: 'AM5' },
  { id: 'gpu-3060-zotac', type: 'GPU', name: 'Zotac Gaming RTX 3060 Twin Edge 12GB', price: 7850000, power: 170, length: 224, recommendedPsuW: 600, recommendedPsuSource: 'https://www.zotac.com/download/mediadrivers/External/GraphicsCard/3060/Brochure/ZT-A30600E2-10M-brochure.pdf' },
  { id: 'gpu-4060', type: 'GPU', name: 'ASUS Dual GeForce RTX 4060 OC 8GB', price: 8690000, power: 115, length: 227, recommendedPsuW: 550, recommendedPsuSource: 'https://www.asus.com/uk/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g/techspec/' },
  { id: 'gpu-4060-gigabyte', type: 'GPU', name: 'Gigabyte RTX 4060 Windforce OC 8GB', price: 7999000, power: 115, length: 192, recommendedPsuW: 450, recommendedPsuSource: 'https://www.gigabyte.com/id/Graphics-Card/GV-N4060WF2OC-8GD/sp' },
  { id: 'gpu-4060-msi', type: 'GPU', name: 'MSI RTX 4060 Ventus 2X Black 8G OC', price: 8450000, power: 120, length: 199, recommendedPsuW: 550, recommendedPsuSource: 'https://storage-asset.msi.com/datasheet/vga/global/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC.pdf' },
  { id: 'mb-b650-aorus', type: 'MAINBOARD', name: 'Gigabyte B650 AORUS Elite AX', price: 6899000, socket: 'AM5', ram: 'DDR5', form: 'ATX' },
  { id: 'mb-b650m', type: 'MAINBOARD', name: 'MSI B650M Gaming Plus WiFi', price: 3590000, socket: 'AM5', ram: 'DDR5', form: 'mATX' },
  { id: 'psu-650', type: 'PSU', name: 'Corsair RM650e 650W', price: 1790000, watts: 650 },
  { id: 'psu-750', type: 'PSU', name: 'Cooler Master MWE Gold 750 V2 750W Full Modular', price: 2590000, watts: 750 },
  { id: 'ram-16-ddr5', type: 'RAM', name: 'Corsair Vengeance 16GB DDR5-5200 CL40 (1x16GB, Intel XMP 3.0; CMK16GX5M1B5200C40)', price: 5790000, ram: 'DDR5' },
  { id: 'ram-32-ddr5', type: 'RAM', name: 'Kingston FURY Beast 32GB DDR5-5600 CL40 (2x16GB, XMP 3.0; KF556C40BBK2-32)', price: 13959000, ram: 'DDR5' },
  { id: 'ssd-nv2', type: 'SSD', name: 'Kingston NV2 1TB', price: 1600000 },
  { id: 'ssd-sn770', type: 'SSD', name: 'WD Black SN770 1TB', price: 2190000 },
];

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
  const inventory = await pool.request().query(`
    SELECT s.name + N'.' + t.name AS table_name
    FROM sys.tables AS t
    JOIN sys.schemas AS s ON s.schema_id=t.schema_id
    WHERE t.is_ms_shipped=0 AND t.name<>N'sysdiagrams'
    ORDER BY s.name, t.name;
  `);
  assert.deepEqual(inventory.recordset.map((row) => row.table_name), PHYSICAL_TABLES, 'SQL physical table inventory');
  const counts = await pool.request()
    .query(`
      SELECT (SELECT COUNT_BIG(*) FROM dbo.ai_external_parts_reference WHERE enabled=1) AS reference_count,
             (SELECT COUNT_BIG(*) FROM dbo.ai_training_examples WHERE enabled=1) AS training_count,
             (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai) AS total_ai_rows,
             (SELECT COUNT_BIG(*) FROM dbo.ai_pc_examples WHERE enabled=1) AS runtime_example_count,
             (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'reference') AS all_reference_rows,
             (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'training') AS all_training_rows,
             (SELECT COUNT_BIG(*) FROM dbo.products) AS products_count,
             (SELECT COUNT_BIG(*) FROM dbo.market) AS market_count;
    `);
  const countRow = counts.recordset[0];
  assert.ok(Number(countRow.total_ai_rows) <= corpusImporter.MAX_AI_TABLE_ROWS, 'du_lieu_ai must stay under the physical table cap');
  assert.equal(Number(countRow.reference_count), 0, 'unverified historical reference corpus must stay out of runtime SQL');
  assert.equal(Number(countRow.all_reference_rows), 0, 'runtime SQL must contain no static reference rows');
  assert.equal(Number(countRow.training_count), 0, 'offline SFT data must stay out of runtime SQL');
  assert.equal(Number(countRow.all_training_rows), 0, 'runtime SQL must contain no training rows');
  assert.equal(Number(countRow.runtime_example_count), PC_AI_EXAMPLES.length, 'approved runtime example count');
  assert.equal(Number(countRow.total_ai_rows), PC_AI_EXAMPLES.length, 'AI table should contain only approved runtime examples');

  const tableRowCounts = {};
  for (const tableName of PHYSICAL_TABLES) {
    const [schema, table] = tableName.split('.');
    const result = await pool.request().query(`SELECT COUNT_BIG(*) AS row_count FROM [${schema}].[${table}];`);
    tableRowCounts[tableName] = Number(result.recordset[0].row_count);
  }
  assert.equal(PHYSICAL_TABLES.length, 13, 'physical table inventory should match the compact schema');
  for (const [tableName, rowCount] of Object.entries(tableRowCounts)) {
    assert.ok(rowCount <= corpusImporter.MAX_AI_TABLE_ROWS, `${tableName} exceeds ${corpusImporter.MAX_AI_TABLE_ROWS} rows`);
  }
  assert.equal(tableRowCounts['dbo.du_lieu_ai'], Number(countRow.total_ai_rows), 'AI physical table count');

  const runtimeExampleRows = await pool.request().query(`
    SELECT ma AS id, chu_de AS topic, cau_hoi AS userPrompt, cau_tra_loi AS assistantResponse, dang_dung AS enabled
    FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'example' AND ten_tap_du_lieu=N'runtime';
  `);
  const runtimeExamplesById = new Map(runtimeExampleRows.recordset.map((row) => [row.id, row]));
  assert.equal(runtimeExamplesById.size, PC_AI_EXAMPLES.length, 'approved runtime examples should be unique and complete');
  for (const expected of PC_AI_EXAMPLES) {
    const actual = runtimeExamplesById.get(expected.id);
    assert.ok(actual, `SQL runtime examples should contain ${expected.id}`);
    assert.equal(actual.topic, expected.topic, `SQL runtime example topic: ${expected.id}`);
    assert.equal(actual.userPrompt, expected.userPrompt, `SQL runtime example prompt: ${expected.id}`);
    assert.equal(actual.assistantResponse, expected.assistantResponse, `SQL runtime example response: ${expected.id}`);
    assert.equal(Number(actual.enabled), 1, `SQL runtime example should be enabled: ${expected.id}`);
  }

  const productRows = await pool.request().query(`
    SELECT id, type, name, CAST(price AS BIGINT) AS price, CAST(power AS INT) AS power,
      socket, ram, form, CAST(length AS INT) AS length, CAST(gpuLength AS INT) AS gpuLength,
      CAST(watts AS INT) AS watts, CAST(recommendedPsuW AS INT) AS recommendedPsuW,
      recommendedPsuSource,
      CAST(retailReferencePrice AS BIGINT) AS retailReferencePrice,
      retailReferenceUrl, CONVERT(varchar(10), retailReferenceCheckedOn, 23) AS retailReferenceCheckedOn,
      retailReferenceAvailability, retailReferenceMatch
    FROM dbo.products;
  `);
  const productById = new Map(productRows.recordset.map((row) => [row.id, row]));
  assert.equal(productById.size, productRows.recordset.length, 'SQL product IDs should be unique');
  assert.equal(productRows.recordset.length, expectedRetailReferences.length, 'SQL catalog must match the audited product count');
  assert.equal(EXPECTED_CATALOG_FACTS.length, productRows.recordset.length, 'catalog fact snapshot should cover every product');
  const numericCatalogFields = new Set(['price', 'power', 'length', 'gpuLength', 'watts', 'recommendedPsuW']);
  for (const expected of EXPECTED_CATALOG_FACTS) {
    const actual = productById.get(expected.id);
    assert.ok(actual, `SQL catalog should contain audited product ${expected.id}`);
    for (const [field, expectedValue] of Object.entries(expected)) {
      if (field === 'id') continue;
      const actualValue = numericCatalogFields.has(field) && actual[field] !== null
        ? Number(actual[field])
        : actual[field];
      assert.equal(actualValue, expectedValue, `catalog ${field}: ${expected.id}`);
    }
  }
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

  const question = 'Theo bộ dữ liệu tham khảo tĩnh trong SQL, AMD Ryzen 7 7700X dùng socket nào?';
  const references = await sqlModels.searchExternalPartReferences(question, 4);
  assert.deepEqual(references, [], 'runtime SQL must not serve unverified historical product facts');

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
      choices: [{ message: { role: 'assistant', content: 'SQL không có dữ liệu đã kiểm chứng cho model này, nên chưa thể xác nhận socket.' } }],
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
    assert.equal(completionCalls, 2, 'an unsupported product fact should pass through expert review before the final answer');
    const systemPrompt = outgoing?.messages?.find((message) => message.role === 'system')?.content || '';
    assert.match(systemPrompt, /SQL không tìm thấy bản ghi tham khảo tĩnh/i);
    assert.doesNotMatch(systemPrompt, /AMD Ryzen 7 7700X|AM5|iBlessi\/pc-builder-parts/);
    assert.match(response.body.choices[0].message.content, /chưa đủ dữ liệu SQL/i);
    assert.doesNotMatch(response.body.choices[0].message.content, /AM5|socket là/i);
  } finally {
    global.fetch = originalFetch;
    sqlModels.listProducts = originalMethods.listProducts;
    sqlModels.listAiPcExamples = originalMethods.listAiPcExamples;
    sqlModels.listBuildsByUser = originalMethods.listBuildsByUser;
  }

  console.log(JSON.stringify({
    database: target,
    physicalTableCount: PHYSICAL_TABLES.length,
    tableRowCounts,
    aiTableRowLimit: corpusImporter.MAX_AI_TABLE_ROWS,
    totalAiTableRows: Number(countRow.total_ai_rows),
    referenceRowsReadFromSql: Number(countRow.reference_count),
    referenceRowsComparedFieldByField: 0,
    trainingRowsReadFromSql: Number(countRow.training_count),
    trainingRowsComparedFieldByField: 0,
    runtimeExamplesComparedFieldByField: runtimeExamplesById.size,
    catalogFactsComparedFieldByField: EXPECTED_CATALOG_FACTS.length,
    retailReferenceRowsCompared: productById.size,
    offlineSourceCounts: { references: rawRecords.length, training: examples.length },
    liveCatalogProductCount: Number(countRow.products_count),
    liveMarketPriceCount: Number(countRow.market_count),
    runtimeSearch: { matches: references.length },
    aiPromptContainsSqlReference: false,
    lmStudioInference: 'stubbed; request body inspected, no model call made',
  }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ errorCode: error.code, errorNumber: error.number, message: error.message }));
  process.exitCode = 1;
}).finally(async () => {
  if (activePool) await activePool.close();
});
