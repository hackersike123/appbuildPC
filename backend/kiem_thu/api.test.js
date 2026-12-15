const test = require('node:test');
const assert = require('node:assert/strict');

const {
  server,
  compatibility,
  powerAssessment,
  pcChatNeedsExpertReview,
  scanCompletionMatchesCatalog,
  hasVisibleSkuEvidence,
  hasUsableProductPrice,
  normalizeBuildName,
  selectSqlBuild,
  catalogPromptSelection,
  formatCatalogQuestionAnswer,
  catalogForVisionCandidate
} = require('../server');
const sqlModels = require('../kho_sql');
const { requestProjectLmStudio } = require('../dich_vu/ai');
const handleBuildRoutes = require('../duong_dan_api/cau_hinh_pc');
const handleAiRoutes = require('../duong_dan_api/tu_van_ai');
const handleScanRoutes = require('../duong_dan_api/quet_linh_kien');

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
      this.body = JSON.parse(body);
      this.writableEnded = true;
    }
  };
}

test('health and OpenAPI work while debug headers require authentication', async (t) => {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const healthResponse = await fetch(`${baseUrl}/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), {
    ok: true,
    service: 'pcbuild-api'
  });

  const openApiResponse = await fetch(`${baseUrl}/openapi.json`);
  assert.equal(openApiResponse.status, 200);
  const openApi = await openApiResponse.json();
  assert.equal(openApi.openapi, '3.0.3');
  assert.ok(openApi.paths['/api/v1/builds']);

  const debugHeaders = await fetch(`${baseUrl}/api/v1/debug/headers`);
  assert.equal(debugHeaders.status, 401);
  assert.deepEqual(await debugHeaders.json(), {
    error: 'UNAUTHORIZED',
    message: 'Vui lòng đăng nhập để tiếp tục.'
  });
});

test('PSU recommendations honor the GPU maker minimum and explain shortfall', () => {
  const components = [
    { id: 'cpu', type: 'CPU', name: 'CPU thử nghiệm', power: 65 },
    { id: 'gpu', type: 'GPU', name: 'RTX 3060 Twin Edge', power: 170, recommendedPsuW: 600, recommendedPsuSource: 'https://maker.example/gpu.pdf' },
    { id: 'psu', type: 'PSU', name: 'PSU 550W', watts: 550 }
  ];
  const assessment = powerAssessment(components);
  assert.equal(assessment.estimatedLoadW, 235);
  assert.equal(assessment.recommendedPsuW, 600);
  assert.equal(assessment.marginW, -50);
  assert.equal(assessment.marginFromLoadW, 315);
  assert.equal(assessment.marginVsManufacturerW, -50);

  const report = compatibility({ CPU: 'cpu', GPU: 'gpu', PSU: 'psu' }, components);
  assert.equal(report.status, 'warning');
  assert.equal(report.issues[0].code, 'PSU');
  assert.match(report.issues[0].message, /thiếu 50W.*hãng khuyến nghị 600W/);
  assert.match(report.criteria.find((item) => item.code === 'PSU').detail, /PSU 550W.*thiếu 50W/);
});

test('PSU system estimate is not mislabeled as the GPU manufacturer minimum', () => {
  const components = [
    { id: 'cpu', type: 'CPU', name: 'CPU thử nghiệm', power: 65 },
    { id: 'gpu', type: 'GPU', name: 'RTX 4060', power: 500, recommendedPsuW: 550, recommendedPsuSource: 'https://maker.example/4060.pdf' },
    { id: 'psu', type: 'PSU', name: 'PSU 800W', watts: 800 }
  ];
  const report = compatibility({ CPU: 'cpu', GPU: 'gpu', PSU: 'psu' }, components);
  assert.equal(report.powerAssessment.estimatedLoadW, 565);
  assert.equal(report.powerAssessment.recommendedPsuW, 850);
  assert.equal(report.powerAssessment.marginW, -50);
  assert.equal(report.powerAssessment.marginVsManufacturerW, 250);
  assert.match(report.issues[0].message, /thiếu 50W so với mức hệ thống đề nghị 850W \(mức hãng là 550W\)/);
  assert.doesNotMatch(report.issues[0].message, /hãng khuyến nghị 850W/);
});

test('an empty component list reports no estimated or recommended PSU power', () => {
  const assessment = powerAssessment([]);
  assert.equal(assessment.estimatedLoadW, 0);
  assert.equal(assessment.calculatedMinimumW, 0);
  assert.equal(assessment.recommendedPsuW, 0);
  assert.equal(assessment.selectedPsuW, null);
});

test('PSU wattage can be read from its model name and is not counted as system load', () => {
  const components = [
    { id: 'cpu', type: 'CPU', name: 'Ryzen', power: 120, socket: 'AM5' },
    { id: 'gpu', type: 'GPU', name: 'RTX sample', power: 220 },
    { id: 'psu', type: 'PSU', name: 'iStarUSA TC-1200PD8G Gray ATX 1200W Fully Modular', power: 1200 },
    { id: 'board', type: 'MAINBOARD', name: 'Board ATX', socket: 'AM5', form: 'ATX' },
    { id: 'case', type: 'CASE', name: 'Mid Tower', form: 'ATX Mid Tower' }
  ];
  const report = compatibility({ CPU: 'cpu', GPU: 'gpu', PSU: 'psu', MAINBOARD: 'board', CASE: 'case' }, components);
  assert.equal(report.powerAssessment.estimatedLoadW, 340);
  assert.equal(report.powerAssessment.selectedPsuW, 1200);
  assert.equal(report.issues.some((issue) => issue.code === 'PSU'), false);
  assert.equal(report.issues.some((issue) => issue.code === 'CASE_FORM'), false);
});

test('an absent PSU stays unchecked but includes an actionable recommendation', () => {
  const components = [
    { id: 'cpu', type: 'CPU', name: 'CPU thử nghiệm', power: 65, price: 1000000 },
    { id: 'gpu', type: 'GPU', name: 'RTX 4060', power: 115, recommendedPsuW: 550, recommendedPsuSource: 'https://maker.example/4060.pdf', price: 10000000 },
    { id: 'psu-650', type: 'PSU', name: 'PSU 650W', watts: 650, price: 1500000 }
  ];
  const report = compatibility({ CPU: 'cpu', GPU: 'gpu' }, components);
  assert.equal(report.status, 'partial');
  assert.equal(report.powerAssessment.recommendedPsuW, 550);
  assert.equal(report.powerAssessment.selectedPsuW, null);
  assert.equal(report.powerAssessment.marginVsManufacturerW, null);
  assert.equal(report.criteria.find((item) => item.code === 'PSU').status, 'unchecked');
  assert.equal(report.recommendations[0].name, 'PSU 650W');
});

test('high-risk PC questions are sent for expert review when local answers miss required details', () => {
  const answer = (content) => ({ choices: [{ message: { content } }] });
  const question = (content) => [{ role: 'user', content }];

  assert.equal(pcChatNeedsExpertReview(
    question('Dây modular PSU cũ cùng hãng dùng cho PSU mới được không?'),
    answer('Không nên dùng dây cũ nếu chưa rõ model.')
  ), true);
  assert.equal(pcChatNeedsExpertReview(
    question('Dây modular PSU cũ cùng hãng dùng cho PSU mới được không?'),
    answer('Không dùng nếu chưa xác nhận sơ đồ chân pinout theo đúng model PSU.')
  ), false);
  assert.equal(pcChatNeedsExpertReview(
    question('Tôi định nâng cấp GPU, cần kiểm tra những gì?'),
    answer('GPU cần socket CPU phù hợp với mainboard.')
  ), true);
  assert.equal(pcChatNeedsExpertReview(
    question('Tôi định nâng cấp GPU, cần kiểm tra những gì?'),
    answer('GPU không dùng socket CPU; cần kiểm tra khe PCIe và khoảng trống case.')
  ), false);
  assert.equal(pcChatNeedsExpertReview(
    question('PC có mùi khét và tiếng tách điện, tôi làm gì?'),
    answer('Tắt máy và rút điện ngay, không sử dụng lại, gọi kỹ thuật viên.')
  ), false);
  assert.equal(pcChatNeedsExpertReview(
    question('PC có mùi khét và tiếng tách điện, tôi làm gì?'),
    answer('Tắt máy, mở PSU kiểm tra tụ điện.')
  ), true);
  assert.equal(pcChatNeedsExpertReview(
    question('Gửi tôi đúng file BIOS cho mainboard chưa rõ model.'),
    answer('Chưa thể xác định; cần đúng model/revision và manual của hãng.')
  ), false);
  assert.equal(pcChatNeedsExpertReview(
    question('DDR5 memory training ở lần boot đầu, nên làm gì?'),
    answer('Chờ theo manual và quan sát đèn POST, không ngắt nguồn lặp lại.')
  ), false);
  assert.equal(pcChatNeedsExpertReview(
    question('DDR5 memory training ở lần boot đầu, nên làm gì?'),
    answer('Rút điện rồi chờ 15–30 phút để RAM xả.')
  ), true);
});

test('LM Studio reviews a GPU compatibility answer that incorrectly uses CPU socket', async (t) => {
  const oldUrl = process.env.LM_STUDIO_URL;
  const oldModel = process.env.LM_STUDIO_MODEL;
  process.env.LM_STUDIO_URL = 'http://lm-studio.test/v1';
  process.env.LM_STUDIO_MODEL = 'test-model';
  t.after(() => {
    if (oldUrl === undefined) delete process.env.LM_STUDIO_URL;
    else process.env.LM_STUDIO_URL = oldUrl;
    if (oldModel === undefined) delete process.env.LM_STUDIO_MODEL;
    else process.env.LM_STUDIO_MODEL = oldModel;
  });

  const completions = [
    'GPU cần socket CPU phù hợp với mainboard.',
    'GPU không dùng socket CPU; cần kiểm tra khe PCIe, chiều dài GPU với case và PSU.'
  ];
  let requestCount = 0;
  t.mock.method(global, 'fetch', async (_url, init) => {
    requestCount++;
    if (requestCount === 2) {
      const reviewMessages = JSON.parse(init.body).messages;
      assert.match(reviewMessages.at(-1).content, /socket chỉ dùng cho CPU/);
    }
    return {
      ok: true,
      text: async () => JSON.stringify({ choices: [{ message: { role: 'assistant', content: completions.shift() } }] })
    };
  });

  const messages = [
    { role: 'system', content: 'Dữ liệu SQL catalog.' },
    { role: 'user', content: 'Tôi định nâng cấp GPU, bạn cần hỏi tôi những thông tin nào để tư vấn tương thích chính xác?' }
  ];
  const result = await requestProjectLmStudio(messages, {
    shouldFallback: pcChatNeedsExpertReview
  });
  assert.equal(requestCount, 2);
  assert.match(result.choices[0].message.content, /GPU không dùng socket CPU/);

  completions.push(
    'GPU cần socket CPU phù hợp với mainboard.',
    'GPU cần socket CPU tương thích với mainboard.'
  );
  requestCount = 0;
  const safeResult = await requestProjectLmStudio(messages, {
    shouldFallback: pcChatNeedsExpertReview
  });
  assert.equal(requestCount, 2);
  assert.match(safeResult.choices[0].message.content, /Socket là tiêu chí ghép CPU với mainboard/);
  assert.doesNotMatch(safeResult.choices[0].message.content, /GPU cần socket CPU/);
});

test('vision scan only accepts a high-confidence exact catalog product ID', () => {
  const catalog = [{ id: 'gpu-3060-zotac', type: 'GPU', name: 'Zotac RTX 3060 Twin Edge' }];
  const completion = (content) => ({ choices: [{ message: { content } }] });

  assert.equal(scanCompletionMatchesCatalog(completion(
    '{"recognized":true,"productId":"gpu-3060-zotac","confidence":0.98,"summary":"Tem khớp chính xác."}'
  ), catalog), true);
  assert.equal(scanCompletionMatchesCatalog(completion(
    '{"recognized":true,"productId":"gpu-3060-other","confidence":0.99,"summary":"Có vẻ giống."}'
  ), catalog), false);
  assert.equal(scanCompletionMatchesCatalog(completion(
    '{"recognized":true,"productId":"gpu-3060-zotac","confidence":0.7,"summary":"Ảnh chưa đủ rõ."}'
  ), catalog), false);
});

test('vision only confirms an exact GPU SKU when its model number is visibly read', () => {
  const gpu = { id: 'gpu-3060-gigabyte', type: 'GPU', name: 'Gigabyte GeForce RTX 3060 Gaming OC' };
  const gpuTi = { id: 'gpu-5060-ti', type: 'GPU', name: 'ASUS GeForce RTX 5060 Ti OC' };
  assert.equal(hasVisibleSkuEvidence(gpu, { visibleText: 'GIGABYTE GEFORCE RTX' }), false);
  assert.equal(hasVisibleSkuEvidence(gpu, { visibleText: 'GIGABYTE GEFORCE RTX 3060' }), true);
  assert.equal(hasVisibleSkuEvidence(gpuTi, { visibleText: 'ASUS GEFORCE RTX 5060' }), false);
  assert.equal(hasVisibleSkuEvidence(gpuTi, { visibleText: 'ASUS GEFORCE RTX 5060 Ti' }), true);
});

test('unconfirmed vision scans label uncertain OCR and never accept an out-of-catalog SKU', async (t) => {
  const oldUrl = process.env.LM_STUDIO_URL;
  const oldModel = process.env.LM_STUDIO_MODEL;
  const oldVisionModel = process.env.LM_STUDIO_VISION_MODEL;
  process.env.LM_STUDIO_URL = 'http://lm-studio.test/v1';
  process.env.LM_STUDIO_MODEL = 'test-model';
  process.env.LM_STUDIO_VISION_MODEL = 'test-model';
  t.after(() => {
    if (oldUrl === undefined) delete process.env.LM_STUDIO_URL;
    else process.env.LM_STUDIO_URL = oldUrl;
    if (oldModel === undefined) delete process.env.LM_STUDIO_MODEL;
    else process.env.LM_STUDIO_MODEL = oldModel;
    if (oldVisionModel === undefined) delete process.env.LM_STUDIO_VISION_MODEL;
    else process.env.LM_STUDIO_VISION_MODEL = oldVisionModel;
  });

  const catalog = [
    { id: 'gpu-4060', type: 'GPU', name: 'ASUS RTX 4060', price: 8000000, priceSource: 'market' },
    { id: 'gpu-3060', type: 'GPU', name: 'Zotac RTX 3060', price: 6000000, priceSource: 'market' }
  ];
  t.mock.method(sqlModels, 'listProducts', async () => catalog);
  let storedScan;
  t.mock.method(sqlModels, 'createScan', async (scan) => { storedScan = scan; });
  const modelResponses = [
    {
      choices: [{ message: { role: 'assistant', content: JSON.stringify({
        componentType: 'GPU', visibleText: 'GeForce RTX 4090 | BLSS3 | GDDR64', brand: 'NVIDIA',
        modelFamily: 'GeForce RTX 4090', visualDescription: 'Hộp card có hai quạt.', confidence: 0.82,
        summary: 'Một dòng chữ nhỏ có thể là BLSS3 | GDDR64.'
      }) } }]
    },
    {
      choices: [{ message: { role: 'assistant', content: JSON.stringify({
        recognized: false, productId: null, candidateProductIds: ['gpu-4060', 'gpu-3060'],
        componentType: 'GPU', confidence: 0.7, summary: 'Ảnh có thể là RTX 4090; chữ BLSS3 | GDDR64 chưa chắc.'
      }) } }]
    }
  ];
  let calls = 0;
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    text: async () => JSON.stringify(modelResponses[calls++])
  }));

  const response = createMockResponse();
  await handleScanRoutes({
    req: {}, res: response, method: 'POST', parts: ['api', 'v1', 'ai', 'scan'],
    body: {
      imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZL8AAAAASUVORK5CYII=',
      imageMimeType: 'image/png',
    },
    user: { id: 'qa-user', areaId: 'hcm' }, id: () => 'qa-scan'
  });

  assert.equal(calls, 2);
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.status, 'awaiting_confirmation');
  assert.equal(response.body.detectedProductId, null);
  assert.deepEqual(response.body.candidates.map((item) => item.productId).sort(), ['gpu-3060', 'gpu-4060']);
  assert.match(storedScan.analysis, /OCR sơ bộ ghi nhận “GeForce RTX 4090 \| BLSS3 \| GDDR64”; chữ hoặc ký tự nhỏ có thể bị nhận sai/);
  assert.doesNotMatch(storedScan.analysis, /thông tin (?:là|gồm) BLSS3 \| GDDR64/i);
});

test('zero-price catalog items are not treated as priced products', () => {
  assert.equal(hasUsableProductPrice({ price: 0 }), false);
  assert.equal(hasUsableProductPrice({ price: '0' }), false);
  assert.equal(hasUsableProductPrice({ price: null }), false);
  assert.equal(hasUsableProductPrice({ price: 1250000 }), true);
});

test('SQL build selection ignores zero-price items and marks estimates', () => {
  const parts = [
    { id: 'cpu', type: 'CPU', name: 'CPU', price: 500, socket: 'AM5', power: 65, priceSource: 'market' },
    { id: 'board', type: 'MAINBOARD', name: 'Board', price: 500, socket: 'AM5', ram: 'DDR5', form: 'mATX', priceSource: 'market' },
    { id: 'gpu', type: 'GPU', name: 'GPU', price: 600, power: 170, length: 200, recommendedPsuW: 550, priceSource: 'market' },
    { id: 'ram', type: 'RAM', name: 'RAM', price: 100, ram: 'DDR5', priceSource: 'market' },
    { id: 'ssd', type: 'SSD', name: 'SSD', price: 100, priceSource: 'market' },
    { id: 'psu', type: 'PSU', name: 'PSU', price: 100, watts: 650, priceSource: 'market' },
    { id: 'case', type: 'CASE', name: 'Case', price: 100, form: 'mATX', gpuLength: 260, priceSource: 'market' },
    { id: 'cooler', type: 'TẢN NHIỆT', name: 'Cooler', price: 100, socket: 'AM5', priceSource: 'market' }
  ];
  const zeroPrice = parts.map((item) => ({ ...item, id: `zero-${item.id}`, price: 0 }));

  const marketBuild = selectSqlBuild([...zeroPrice, ...parts], 10000, 'test', 'hcm');
  assert.ok(marketBuild);
  const longPurposeBuild = selectSqlBuild(
    parts,
    10000,
    'Tạo cấu hình PC gaming cho công việc đồ họa và chơi game với ngân sách dài hơn giới hạn tên lưu SQL',
    'hcm'
  );
  assert.ok(longPurposeBuild);
  assert.ok(longPurposeBuild.name.length >= 2 && longPurposeBuild.name.length <= 60);
  assert.equal(marketBuild.totalPrice, 2100);
  assert.equal(marketBuild.priceEstimate, false);

  const estimatedBuild = selectSqlBuild(
    parts.map((item) => ({ ...item, priceSource: 'catalog_estimate' })),
    10000,
    'test',
    'hcm'
  );
  assert.ok(estimatedBuild);
  assert.equal(estimatedBuild.priceEstimate, true);
});

test('structured catalog answers count and list only matching SQL products', () => {
  const catalog = [
    { id: 'gpu-a', type: 'GPU', name: 'RTX 4060 A', price: 8500000, priceSource: 'market' },
    { id: 'gpu-b', type: 'GPU', name: 'RTX 4060 Ti B', price: 10500000, priceSource: 'catalog_estimate' },
    { id: 'cpu-a', type: 'CPU', name: 'CPU A', price: 2000000, priceSource: 'market' }
  ];
  const answer = formatCatalogQuestionAnswer('GPU dưới 10 triệu', catalog);
  assert.match(answer, /SQL tìm thấy 1 GPU/);
  assert.match(answer, /RTX 4060 A — 8\.500\.000 ₫ \(giá thị trường SQL\)/);
  assert.doesNotMatch(answer, /RTX 4060 Ti B/);
  assert.doesNotMatch(answer, /CPU A/);
  assert.equal(formatCatalogQuestionAnswer('Tôi muốn hỏi về GPU', catalog), null);
});

test('structured catalog answers recognize explicit model and minimum price filters', () => {
  const catalog = [
    { id: 'gpu-a', type: 'GPU', name: 'ASUS RTX 4060', price: 8500000, priceSource: 'market' },
    { id: 'gpu-b', type: 'GPU', name: 'ASUS RTX 4060 Ti', price: 12000000, priceSource: 'market' },
    { id: 'gpu-c', type: 'GPU', name: 'MSI RTX 5060', price: 14000000, priceSource: 'catalog_estimate' }
  ];
  const answer = formatCatalogQuestionAnswer('RTX 4060 từ 10 triệu', catalog);
  assert.match(answer, /SQL tìm thấy 1 GPU có giá từ 10\.000\.000 ₫/);
  assert.match(answer, /ASUS RTX 4060 Ti/);
  assert.match(answer, /giá thị trường SQL/);
});

test('structured catalog answers honor a Vietnamese price range', () => {
  const catalog = [
    { id: 'gpu-low', type: 'GPU', name: 'GPU 4 triệu', price: 4000000, priceSource: 'market' },
    { id: 'gpu-mid', type: 'GPU', name: 'GPU 7 triệu', price: 7000000, priceSource: 'market' },
    { id: 'gpu-high', type: 'GPU', name: 'GPU 12 triệu', price: 12000000, priceSource: 'market' }
  ];
  const answer = formatCatalogQuestionAnswer('GPU từ 5 đến 10 triệu', catalog);
  assert.match(answer, /SQL tìm thấy 1 GPU trong khoảng 5\.000\.000–10\.000\.000 ₫/);
  assert.match(answer, /GPU 7 triệu/);
  assert.doesNotMatch(answer, /GPU 4 triệu|GPU 12 triệu/);
});

test('structured catalog answers honor the requested number of recommendations', () => {
  const catalog = [
    { id: 'gpu-a', type: 'GPU', name: 'GPU A', price: 6000000, priceSource: 'market' },
    { id: 'gpu-b', type: 'GPU', name: 'GPU B', price: 7000000, priceSource: 'market' },
    { id: 'gpu-c', type: 'GPU', name: 'GPU C', price: 8000000, priceSource: 'market' }
  ];
  const answer = formatCatalogQuestionAnswer('Gợi ý 2 GPU dưới 10 triệu', catalog);
  assert.match(answer, /SQL tìm thấy 3 GPU có giá không quá 10\.000\.000 ₫; dưới đây là 2 lựa chọn/);
  assert.match(answer, /1\. GPU A/);
  assert.match(answer, /2\. GPU B/);
  assert.doesNotMatch(answer, /3\. GPU C/);
});

test('general GPU-upgrade advice is sent to the AI instead of being mistaken for a price filter', () => {
  const catalog = [
    { id: 'gpu-a', type: 'GPU', name: 'GPU A', price: 6000000, priceSource: 'market' }
  ];
  assert.equal(
    formatCatalogQuestionAnswer('Tôi định nâng cấp GPU, bạn cần hỏi tôi những thông tin nào để tư vấn tương thích chính xác?', catalog),
    null
  );
});

test('CPU model digits are not mistaken for a catalog price filter', () => {
  assert.equal(
    formatCatalogQuestionAnswer('Theo bộ dữ liệu tham khảo, AMD Ryzen 7 7700X dùng socket nào?', []),
    null
  );
});

test('AI chat uses SQL for filtered catalog questions without asking the model to count', async (t) => {
  const catalog = [
    { id: 'gpu-a', type: 'GPU', name: 'ASUS RTX 4060', price: 8500000, priceSource: 'market' },
    { id: 'gpu-b', type: 'GPU', name: 'Gigabyte RTX 4060', price: 9250000, priceSource: 'market' },
    { id: 'gpu-c', type: 'GPU', name: 'RTX 5060', price: 12000000, priceSource: 'market' }
  ];
  t.mock.method(sqlModels, 'listProducts', async () => catalog);
  t.mock.method(sqlModels, 'listAiPcExamples', async () => []);
  t.mock.method(sqlModels, 'listBuildsByUser', async () => []);
  t.mock.method(sqlModels, 'searchExternalPartReferences', async () => []);

  const res = createMockResponse();
  await handleAiRoutes({
    req: {}, res, method: 'POST', parts: ['api', 'v1', 'ai', 'chat'],
    body: { messages: [{ role: 'user', content: 'GPU dưới 10 triệu' }] },
    user: { id: 'user-test', areaId: 'hcm' }
  });

  assert.equal(res.statusCode, 200);
  assert.match(res.body.choices[0].message.content, /SQL tìm thấy 2 GPU/);
  assert.match(res.body.choices[0].message.content, /ASUS RTX 4060/);
  assert.match(res.body.choices[0].message.content, /Gigabyte RTX 4060/);
  assert.doesNotMatch(res.body.choices[0].message.content, /RTX 5060/);
});

test('AI chat skips historical reference rows for normal product questions', async (t) => {
  const oldUrl = process.env.LM_STUDIO_URL;
  const oldModel = process.env.LM_STUDIO_MODEL;
  process.env.LM_STUDIO_URL = 'http://lm-studio.test/v1';
  process.env.LM_STUDIO_MODEL = 'test-model';
  t.after(() => {
    if (oldUrl === undefined) delete process.env.LM_STUDIO_URL;
    else process.env.LM_STUDIO_URL = oldUrl;
    if (oldModel === undefined) delete process.env.LM_STUDIO_MODEL;
    else process.env.LM_STUDIO_MODEL = oldModel;
  });

  t.mock.method(sqlModels, 'listProducts', async () => []);
  t.mock.method(sqlModels, 'listAiPcExamples', async () => []);
  t.mock.method(sqlModels, 'listBuildsByUser', async () => []);
  let referenceSearchCount = 0;
  t.mock.method(sqlModels, 'searchExternalPartReferences', async () => {
    referenceSearchCount++;
    return [];
  });
  let requestCount = 0;
  t.mock.method(global, 'fetch', async () => {
    requestCount++;
    return {
      ok: true,
      text: async () => JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Hãy đối chiếu mã CPU với socket mainboard và tài liệu AMD trước khi chọn linh kiện.' } }] })
    };
  });

  const res = createMockResponse();
  await handleAiRoutes({
    req: {},
    res,
    method: 'POST',
    parts: ['api', 'v1', 'ai', 'chat'],
    body: { messages: [{ role: 'user', content: 'Ryzen 7 7700X dùng socket gì để ghép mainboard?' }] },
    user: { id: 'ai-chat-review-test', areaId: 'hcm' }
  });

  assert.equal(res.statusCode, 200);
  assert.equal(requestCount, 1);
  assert.equal(referenceSearchCount, 0);
  assert.match(res.body.choices[0].message.content, /đối chiếu mã CPU với socket mainboard/);
});

test('gaming SQL build selection favors the stronger priced GPU within the budget', () => {
  const parts = [
    { id: 'cpu', type: 'CPU', name: 'CPU', price: 500, socket: 'AM5', power: 65, priceSource: 'market' },
    { id: 'board', type: 'MAINBOARD', name: 'Board', price: 500, socket: 'AM5', ram: 'DDR5', form: 'mATX', priceSource: 'market' },
    { id: 'gpu-entry', type: 'GPU', name: 'GPU entry', price: 600, power: 65, length: 200, priceSource: 'market' },
    { id: 'gpu-strong', type: 'GPU', name: 'GPU strong', price: 1800, power: 170, length: 220, recommendedPsuW: 550, priceSource: 'market' },
    { id: 'ram', type: 'RAM', name: 'RAM', price: 100, ram: 'DDR5', priceSource: 'market' },
    { id: 'ssd', type: 'SSD', name: 'SSD', price: 100, priceSource: 'market' },
    { id: 'psu', type: 'PSU', name: 'PSU', price: 100, watts: 650, priceSource: 'market' },
    { id: 'case', type: 'CASE', name: 'Case', price: 100, form: 'mATX', gpuLength: 260, priceSource: 'market' },
    { id: 'cooler', type: 'TẢN NHIỆT', name: 'Cooler', price: 100, socket: 'AM5', priceSource: 'market' }
  ];
  const build = selectSqlBuild(parts, 10000, 'gaming', 'hcm');
  assert.equal(build.components.GPU, 'gpu-strong');
  assert.ok(build.totalPrice <= 10000);
});

test('LM Studio build names are trimmed and bounded to the SQL name limit', () => {
  assert.equal(normalizeBuildName('  '), 'PC theo yêu cầu');
  const longName = normalizeBuildName('😀'.repeat(80));
  assert.ok(longName.length >= 2 && longName.length <= 60);
  assert.equal(longName, '😀'.repeat(30));
});

test('PC chat receives a compact catalog slice that includes matching products', () => {
  const catalog = [
    ...Array.from({ length: 200 }, (_, index) => ({
      id: `cpu-${index}`,
      type: 'CPU',
      name: `CPU model ${index}`,
      price: 2000000 + index,
      priceSource: 'market'
    })),
    ...Array.from({ length: 80 }, (_, index) => ({
      id: `gpu-rtx-4060-${index}`,
      type: 'GPU',
      name: `RTX 4060 model ${index}`,
      price: 10000000 + index,
      priceSource: 'market'
    }))
  ];
  const selected = catalogPromptSelection(
    catalog,
    [{ role: 'user', content: 'Tìm card RTX 4060 trong SQL' }]
  );
  assert.ok(selected.length <= 32);
  assert.ok(selected.some((item) => item.name.includes('RTX 4060')));
  assert.ok(selected.some((item) => item.type === 'GPU'));
});

test('vision catalog context stays bounded and promotes OCR model matches', () => {
  const catalog = [
    ...Array.from({ length: 100 }, (_, index) => ({
      id: `gpu-other-${index}`,
      type: 'GPU',
      name: `GPU unrelated model ${index}`,
      price: 5000000 + index,
      priceSource: 'catalog_estimate'
    })),
    { id: 'gpu-rtx-4060', type: 'GPU', name: 'Gigabyte RTX 4060 Windforce OC', price: 7000000, priceSource: 'market' }
  ];
  const selected = catalogForVisionCandidate(
    { componentType: 'GPU', visibleText: 'Gigabyte RTX 4060 Windforce' },
    catalog
  );
  assert.ok(selected.length <= 80);
  assert.ok(selected.some((item) => item.id === 'gpu-rtx-4060'));
});

test('vision shortlist follows visible GPU family text over a conflicting visual guess', () => {
  const selected = catalogForVisionCandidate(
    { componentType: 'GPU', brand: 'Gigabyte', visibleText: 'GIGABYTE GEFORCE RTX', modelFamily: 'Radeon RX 7600' },
    [
      { id: 'gpu-rx-7600', type: 'GPU', name: 'Gigabyte Radeon RX 7600 Gaming', price: 100 },
      { id: 'gpu-rtx-3050', type: 'GPU', name: 'Gigabyte GeForce RTX 3050 Eagle', price: 200 }
    ]
  );
  assert.equal(selected[0].id, 'gpu-rtx-3050');
});

test('build component updates accept a valid component type', async (t) => {
  const cpu = { id: 'cpu-test', type: 'CPU', name: 'QA CPU', price: 1000, power: 65 };
  const build = {
    id: 'build-test',
    userId: 'user-test',
    name: 'QA build',
    budget: 10000,
    areaId: 'hcm',
    components: {},
    version: 1,
    status: 'draft'
  };
  t.mock.method(sqlModels, 'getBuildById', async () => build);
  t.mock.method(sqlModels, 'getProductById', async () => cpu);
  t.mock.method(sqlModels, 'listProducts', async () => [cpu]);
  t.mock.method(sqlModels, 'updateBuild', async (_buildId, _userId, fields) => {
    build.components = fields.components;
    build.version += 1;
    return build;
  });

  const res = createMockResponse();
  await handleBuildRoutes({
    req: {},
    res,
    method: 'PUT',
    parts: ['api', 'v1', 'builds', 'build-test', 'components', 'CPU'],
    body: { productId: cpu.id },
    user: { id: 'user-test', areaId: 'hcm' }
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.components.CPU.id, cpu.id);
});

test('AI SQL build generation works without pinned components', async (t) => {
  const catalog = [
    { id: 'cpu', type: 'CPU', name: 'CPU', price: 500, socket: 'AM5', power: 65, priceSource: 'market' },
    { id: 'board', type: 'MAINBOARD', name: 'Board', price: 500, socket: 'AM5', ram: 'DDR5', form: 'mATX', priceSource: 'market' },
    { id: 'gpu', type: 'GPU', name: 'GPU', price: 600, power: 170, length: 200, recommendedPsuW: 550, priceSource: 'market' },
    { id: 'ram', type: 'RAM', name: 'RAM', price: 100, ram: 'DDR5', priceSource: 'market' },
    { id: 'ssd', type: 'SSD', name: 'SSD', price: 100, priceSource: 'market' },
    { id: 'psu', type: 'PSU', name: 'PSU', price: 100, watts: 650, priceSource: 'market' },
    { id: 'case', type: 'CASE', name: 'Case', price: 100, form: 'mATX', gpuLength: 260, priceSource: 'market' },
    { id: 'cooler', type: 'TẢN NHIỆT', name: 'Cooler', price: 100, socket: 'AM5', priceSource: 'market' }
  ];
  t.mock.method(sqlModels, 'listAreas', async () => [{ id: 'hcm', name: 'TP. Hồ Chí Minh' }]);
  t.mock.method(sqlModels, 'listProducts', async () => catalog);

  const res = createMockResponse();
  await handleAiRoutes({
    req: {},
    res,
    method: 'POST',
    parts: ['api', 'v1', 'ai', 'generate-build'],
    body: { budget: 10000, purpose: 'test', areaId: 'hcm' },
    user: { id: 'user-test', areaId: 'hcm' }
  });

  assert.equal(res.statusCode, 200);
  assert.equal(Object.keys(res.body.components).length, 8);
});

test('AI build generation rejects an invalid pinned component type', async (t) => {
  t.mock.method(sqlModels, 'listAreas', async () => [{ id: 'hcm', name: 'TP. Hồ Chí Minh' }]);
  t.mock.method(sqlModels, 'listProducts', async () => [
    { id: 'cpu', type: 'CPU', name: 'CPU', price: 500, priceSource: 'market' }
  ]);

  const res = createMockResponse();
  await handleAiRoutes({
    req: {},
    res,
    method: 'POST',
    parts: ['api', 'v1', 'ai', 'generate-build'],
    body: {
      budget: 10000,
      purpose: 'test',
      areaId: 'hcm',
      pinnedComponents: { NOT_A_COMPONENT: 'cpu' }
    },
    user: { id: 'user-test', areaId: 'hcm' }
  });

  assert.equal(res.statusCode, 422);
  assert.equal(res.body.error, 'INVALID_PINNED_COMPONENT');
});
