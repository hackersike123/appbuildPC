const assert = require('node:assert/strict');
const test = require('node:test');

const { isStaticPartReferenceRequest, extractReferenceSearchTerms, buildReferenceSearchQuery } = require('../kho_sql/ai_du_lieu');
const { pcKnowledgePrompt } = require('../dich_vu/cau_hinh_pc');
const { DATASET, SOURCE_COMMIT, VERIFIED_MEMORY_FACTS, VERIFIED_MEMORY_FACT_COUNT, verifiedMemoryCorrection } = require('../dich_vu/thong_so_hang');

test('ghi đè RAM theo hãng có nguồn kiểm chứng và loại các báo động giả', () => {
  assert.equal(VERIFIED_MEMORY_FACT_COUNT, 98);
  assert.equal(VERIFIED_MEMORY_FACTS.length, 98);
  assert.ok(VERIFIED_MEMORY_FACTS.every((fact) => fact.urls.length > 0
    && fact.urls.every((url) => /^https:\/\/(www\.)?(asrock\.com|asus\.com|rog\.asus\.com|gigabyte\.com|msi\.com|biostar-usa\.com)\//i.test(url))));
  for (const fact of VERIFIED_MEMORY_FACTS) {
    const correction = verifiedMemoryCorrection({
      category: 'motherboard',
      name: fact.name,
      sourceDataset: DATASET,
      sourceCommit: SOURCE_COMMIT,
    }, { max_memory: fact.from });
    assert.match(correction, new RegExp(`ghi tối đa ${fact.to} GB`), fact.name);
    assert.ok(fact.urls.every((url) => correction.includes(url)), fact.name);
  }

  const reference = (name, sourceCommit = SOURCE_COMMIT) => ({
    category: 'motherboard',
    name,
    sourceDataset: DATASET,
    sourceCommit,
  });

  assert.match(verifiedMemoryCorrection(reference('ASRock Z790 PG-ITX/TB4'), { max_memory: 96 }), /ghi tối đa 128 GB/);
  assert.match(verifiedMemoryCorrection(reference('MSI PRO B850M-A WIFI'), { max_memory: 128 }), /ghi tối đa 256 GB/);
  assert.match(verifiedMemoryCorrection(reference('Gigabyte Z890 AORUS TACHYON ICE'), { max_memory: 256 }), /ghi tối đa 128 GB/);
  assert.equal(verifiedMemoryCorrection(reference('Asus ROG STRIX Z790-I GAMING WIFI'), { max_memory: 96 }), null);
  assert.equal(verifiedMemoryCorrection(reference('MSI MPG Z790 CARBON WIFI'), { max_memory: 192 }), null);
  assert.equal(verifiedMemoryCorrection(reference('MSI Z790 GAMING PLUS WIFI'), { max_memory: 192 }), null);
  assert.equal(verifiedMemoryCorrection(reference('ASRock B450 Steel Legend', 64, 'future-commit'), { max_memory: 64 }), null);
});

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
  assert.deepEqual(extractReferenceSearchTerms('Theo bộ tham khảo, Antec C8 Curve Wood là case nào?'), ['c8']);
  assert.deepEqual(extractReferenceSearchTerms('Theo bộ tham khảo, GPU tầm 20 triệu phù hợp?'), []);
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
  assert.match(query.text, /LOWER\(name\) LIKE @namePhrase/);
  assert.equal(query.params.namePhrase, '%rtx 5060 ti%');
});

test('reference search ranks a complete product name above short model-code collisions', () => {
  const query = buildReferenceSearchQuery('Theo bộ tham khảo, Antec C8 Curve Wood kích thước thế nào?');

  assert.ok(query);
  assert.equal(query.params.namePhrase, '%antec c8 curve wood%');
  assert.match(query.text, /CASE WHEN LOWER\(name\) LIKE @namePhrase THEN 100 ELSE 0 END/);
  assert.match(query.text, /LOWER\(name\) LIKE @term0/);
  assert.ok(query.params.limit <= 5);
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
      name: 'MAXSUN iCraft',
      specsJson: '{"chipset":"Arc B580","length":241,"memory":12}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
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
  assert.match(prompt, /Arc B580 iCraft 12G xác nhận kích thước 315 × 128 × 44 mm/);
  assert.match(prompt, /không trình bày 241 mm là kích thước đã xác minh/);
  assert.match(prompt, /giá trị bị nêu là sai lệch/);
});

test('AI prompt corrects the exact XFX Mercury RX 9070 XT clocks', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, xung GPU này thế nào?' }],
    [{
      category: 'gpu',
      name: 'XFX Mercury',
      specsJson: '{"chipset":"Radeon RX 9070 XT","core_clock":1870,"boost_clock":3100,"memory":16}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }],
  );

  assert.match(prompt, /RX-97TMERCB9/);
  assert.match(prompt, /base clock 1660 MHz, game clock 2400 MHz và boost clock 2970 MHz/);
  assert.match(prompt, /3100 MHz thuộc một số biến thể OC khác/);
});

test('AI prompt flags manufacturer corrections in the 2025 community snapshot', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Thông số hiện nay của các món trong bộ tham khảo là gì?' }],
    [{
      category: 'motherboard',
      name: 'ASRock B450 Steel Legend',
      specsJson: '{"max_memory":64,"form_factor":"ATX","socket":"AM4"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'motherboard',
      name: 'ASRock Z790 Nova WiFi',
      specsJson: '{"max_memory":192,"form_factor":"ATX","socket":"LGA1700"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'motherboard',
      name: 'Gigabyte B650 AORUS ELITE AX',
      specsJson: '{"max_memory":192,"form_factor":"ATX","socket":"AM5"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'motherboard',
      name: 'Asus B850M MAX GAMING WIFI',
      specsJson: '{"max_memory":256,"form_factor":"ATX","socket":"AM5"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'case',
      name: 'Antec C8 Curve Wood',
      specsJson: '{"type":"ATX Mid Tower"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }],
  );

  assert.match(prompt, /ghi tối đa 128 GB/);
  assert.match(prompt, /Ảnh chụp nguồn năm 2025 ghi 192 GB; trang hãng được đối chiếu ngày 15\/12\/2026 ghi tối đa 256 GB/);
  assert.match(prompt, /256 GB cho rev\. 1\.0\/1\.1 và rev\. 1\.2/);
  assert.match(prompt, /Snapshot không lưu revision/);
  assert.match(prompt, /xác nhận bo mạch này là mATX 24,4 × 24,4 cm/);
  assert.match(prompt, /xác định C8 Curve Wood là Full Tower/);
});

test('prompt nêu giới hạn RAM B450 và BIOSTAR cùng điều kiện phần cứng', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Dung lượng RAM tối đa hiện tại của các bo này?' }],
    [{
      category: 'motherboard',
      name: 'ASRock B450M Steel Legend',
      specsJson: '{"max_memory":64,"form_factor":"Micro ATX","socket":"AM4"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'motherboard',
      name: 'MSI B450 TOMAHAWK',
      specsJson: '{"max_memory":64,"form_factor":"ATX","socket":"AM4"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'motherboard',
      name: 'Biostar B650MT',
      specsJson: '{"max_memory":96,"form_factor":"Micro ATX","socket":"AM5"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }],
  );

  assert.match(prompt, /Ảnh chụp nguồn năm 2025 ghi 64 GB; trang hãng được đối chiếu ngày 15\/12\/2026 ghi tối đa 128 GB/);
  assert.match(prompt, /ComboPI 1\.0\.0\.3 trở lên/);
  assert.match(prompt, /trang thông số hiện hành ghi 128 GB/);
});

test('AI prompt applies independently verified B850 and Z890 memory corrections', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Thông số bộ tham khảo hiện nay là gì?' }],
    [{
      category: 'motherboard',
      name: 'MSI PRO B850M-A WIFI',
      specsJson: '{"max_memory":128,"form_factor":"Micro-ATX","socket":"AM5"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'motherboard',
      name: 'Gigabyte Z890 AORUS TACHYON ICE',
      specsJson: '{"max_memory":256,"form_factor":"E-ATX","socket":"LGA1851"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }],
  );

  assert.match(prompt, /name":"MSI PRO B850M-A WIFI"[\s\S]*?ghi tối đa 256 GB/);
  assert.match(prompt, /2 khe DDR5, tối đa 64 GB mỗi khe/);
});

test('AI prompt preserves case snapshot discrepancies and conditional clearances', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, các case này có giới hạn nào?' }],
    [{
      category: 'case',
      name: 'Cooler Master MasterBox Q300L (MCB-Q300L-KANN-S00)',
      specsJson: '{"max_cpu_cooler_mm":157,"max_gpu_length_mm":360}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/q300l',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'case',
      name: 'Cooler Master NR200 (MCB-NR200-KNNN-S00)',
      specsJson: '{"max_cpu_cooler_mm":155,"max_gpu_length_mm":330,"supports_form_factors":["ITX"]}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/nr200',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'case',
      name: 'Fractal Design Terra (Jade)',
      specsJson: '{"max_cpu_cooler_mm":48,"max_gpu_length_mm":322}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/terra',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'case',
      name: 'Montech XR (Black)',
      specsJson: '{"max_cpu_cooler_mm":175,"max_gpu_length_mm":420,"supports_form_factors":["ATX"]}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/xr',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'case',
      name: 'NZXT H5 Flow (2024 Edition, CC-H52FB-01)',
      specsJson: '{"max_cpu_cooler_mm":170,"max_gpu_length_mm":410,"supports_form_factors":["ATX","mATX","ITX"]}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/h5-flow-2024',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }],
  );

  assert.match(prompt, /157 mm/);
  assert.match(prompt, /159 mm/);
  assert.match(prompt, /Mini-DTX/);
  assert.match(prompt, /76 mm khi lắp GPU dọc/);
  assert.match(prompt, /spine chỉnh được/);
  assert.match(prompt, /ATX, Micro-ATX và Mini-ITX/);
  assert.match(prompt, /E-ATX có bề rộng tối đa 277 mm/);
});

test('AI prompt corrects verified case type, panel, and motherboard fit discrepancies', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, các case này có kiểu gì?' }],
    [{
      category: 'case',
      name: 'Antec FLUX SE',
      specsJson: '{"side_panel":"Tempered Glass","type":"ATX Mid Tower"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'case',
      name: 'CiT Range',
      specsJson: '{"color":"Black","type":"ATX Mid Tower"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }, {
      category: 'case',
      name: 'Silverstone RM52',
      specsJson: '{"internal_35_bays":2,"type":"ATX Full Tower"}',
      sourceDataset: 'docyx/pc-part-dataset',
      sourceUrl: 'https://github.com/docyx/pc-part-dataset',
      sourceCommit: 'c52a04ca9465c83997ed335f7767b09a2005dd26',
      snapshotDate: '2025-07-23',
      license: 'MIT',
    }],
  );

  assert.match(prompt, /cả hai mặt bên là tấm cách âm/);
  assert.match(prompt, /case Micro-ATX, hỗ trợ main Micro-ATX và Mini-ITX/);
  assert.match(prompt, /khung rackmount 5U/);
  assert.match(prompt, /cặp vị trí phụ gắn với khay PSU SFX/);
});

test('AI prompt does not confuse PSU electrical standards with physical size or cable ends', () => {
  const prompt = pcKnowledgePrompt(
    [],
    'hcm',
    [],
    null,
    [{ role: 'user', content: 'Theo bộ tham khảo, PSU có kích cỡ và đầu cấp GPU nào?' }],
    [{
      category: 'psu',
      name: 'NZXT C1000 Gold ATX 3.1',
      specsJson: '{"form_factor":"ATX 3.1","wattage_w":1000,"pcie_5_connectors":1}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/c1000',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }, {
      category: 'psu',
      name: 'MSI MPG A850GS PCIE5',
      specsJson: '{"form_factor":"ATX 3.1","wattage_w":850,"pcie_5_connectors":2}',
      sourceDataset: 'iBlessi/pc-builder-parts',
      sourceUrl: 'https://example.invalid/a850gs',
      sourceCommit: 'abc123def456',
      snapshotDate: '2026-10-01',
      license: 'CC BY 4.0',
    }],
  );

  assert.match(prompt, /chuẩn nguồn, không phải kích cỡ vật lý ATX/);
  assert.match(prompt, /một đầu 12V-2x6/);
  assert.match(prompt, /chưa định nghĩa phía nào của cáp/);
  assert.match(prompt, /Không kết luận PSU có hai đầu cấp GPU/);
});

test('AI prompt omits the external section when SQL found no matching rows', () => {
  const prompt = pcKnowledgePrompt([], 'hcm', [], null, [], []);

  assert.match(prompt, /không tìm thấy bản ghi tham khảo/i);
});

test('AI prompt preserves the MSI RTX 4060 manufacturer power range', () => {
  const prompt = pcKnowledgePrompt([
    { id: 'gpu-4060-msi', type: 'GPU', name: 'MSI RTX 4060 Ventus 2X Black 8G OC', power: 120, price: 8450000, priceSource: 'catalog_estimate' },
  ], 'hcm', [], null, [{ role: 'user', content: 'Card MSI RTX 4060 Ventus dùng bao nhiêu điện?' }], []);

  assert.match(prompt, /115 W hoặc 120 W/);
  assert.match(prompt, /120 W làm cận trên bảo thủ/);
  assert.match(prompt, /không gọi 120 W là mức tiêu thụ cố định/);
});
