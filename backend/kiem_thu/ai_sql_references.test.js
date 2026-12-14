const assert = require('node:assert/strict');
const test = require('node:test');

const { isStaticPartReferenceRequest, extractReferenceSearchTerms, buildReferenceSearchQuery } = require('../kho_sql/ai_du_lieu');
const { pcKnowledgePrompt } = require('../dich_vu/cau_hinh_pc');

test('static part corpus is retrieved only for explicit reference-data requests', () => {
  assert.equal(isStaticPartReferenceRequest('Theo bộ dữ liệu tham khảo tĩnh trong SQL, 7700X dùng socket nào?'), true);
  assert.equal(isStaticPartReferenceRequest('Cho tôi xem dataset pc-builder-parts'), true);
  assert.equal(isStaticPartReferenceRequest('Ryzen 7 7700X dùng socket nào?'), false);
  assert.equal(isStaticPartReferenceRequest('Tư vấn card RTX 4060 cho cấu hình này'), false);
  assert.equal(isStaticPartReferenceRequest('Giá tham khảo của RTX 4060 là bao nhiêu?'), false);
});

test('reference search extracts model identifiers instead of budget numbers', () => {
  assert.deepEqual(
    extractReferenceSearchTerms('Từ dữ liệu tham khảo, socket Ryzen 7 7700X là gì? Ngân sách 20 triệu.'),
    ['7700x'],
  );
});

test('reference lookup is parameterized and scoped to the static reference dataset', () => {
  const query = buildReferenceSearchQuery('GPU RTX 5060 Ti', 4);

  assert.ok(query);
  assert.match(query.text, /dbo\.ai_external_parts_reference/);
  assert.match(query.text, /datasetName = @datasetName/);
  assert.doesNotMatch(query.text, /5060/i);
  assert.equal(query.params.datasetName, 'open_parts_2026_v1');
  assert.ok(query.params.limit <= 5);
  assert.ok(Object.values(query.params).some((value) => String(value).includes('5060')));
});

test('AI prompt labels external SQL rows as static and keeps live catalog authoritative', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, Ryzen 7 7700X dùng socket nào?' }],
    [{
      category: 'cpu',
      name: 'AMD Ryzen 7 7700X',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/7700x',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      specsJson: '{"socket":"AM5","cores":8}',
    }],
  );

  assert.match(prompt, /AMD Ryzen 7 7700X/);
  assert.match(prompt, /AM5/);
  assert.match(prompt, /iBlessi\/pc-builder-parts/);
  assert.match(prompt, /B650E/);
  assert.match(prompt, /không khẳng định hỗ trợ/i);
  assert.match(prompt, /https:\/\/example\.invalid\/7700x/);
  assert.match(prompt, /abc123def456/);
  assert.match(prompt, /2026-10-01/);
  assert.match(prompt, /tham khảo tĩnh/i);
  assert.match(prompt, /không phải catalog/i);
  assert.match(prompt, /dbo\.products/);
  assert.match(prompt, /giá hiện tại/);
  assert.match(prompt, /tương thích/);
});

test('AI prompt preserves known Intel CPU snapshot limitations', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, Intel Core i7-14700K có thông số gì?' }],
    [{
      category: 'cpu',
      name: 'Intel Core i7-14700K',
      specsJson: '{"tdp_w":253,"ram_type":"DDR5","supported_chipsets":["Z790","B760"]}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/14700k',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }],
  );

  assert.match(prompt, /Maximum Turbo Power/);
  assert.match(prompt, /không gọi nó là TDP/);
  assert.match(prompt, /DDR5 không loại trừ DDR4/);
  assert.match(prompt, /600-series/);
  assert.match(prompt, /không trình bày giá trị bị nêu là sai lệch\/thiếu\/không chuẩn hóa/);
});

test('AI prompt preserves GPU snapshot discrepancies against manufacturer pages', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, thông số GPU là gì?' }],
    [{
      category: 'gpu',
      name: 'AMD Radeon RX 7800 XT 16GB',
      specsJson: '{"length_mm":280,"tgp_w":263,"vram_gb":16}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/rx-7800-xt',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'gpu',
      name: 'AMD Radeon RX 7700 XT 12GB',
      specsJson: '{"length_mm":266,"tgp_w":245,"vram_gb":12}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/rx-7700-xt',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'gpu',
      name: 'AMD Radeon RX 7900 GRE 16GB',
      specsJson: '{"length_mm":303,"tgp_w":250,"vram_gb":16}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/rx-7900-gre',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }],
  );

  assert.match(prompt, /263 W/);
  assert.match(prompt, /266 W Typical Board Power/);
  assert.match(prompt, /RX 7700 XT ghi 267 mm/);
  assert.match(prompt, /303 mm là kích thước khi có bracket/);
  assert.match(prompt, /thân card dài 290 mm/);
  assert.match(prompt, /giá trị bị nêu là sai lệch/);
});

test('AI prompt omits the external section when SQL found no matching rows', () => {
  const prompt = pcKnowledgePrompt([], 'hcm', [], null, [], []);

  assert.match(prompt, /không tìm thấy bản ghi tham khảo/i);
});
