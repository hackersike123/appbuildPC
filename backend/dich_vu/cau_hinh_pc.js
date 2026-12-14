const sqlModels = require('../kho_sql');
const money = (value) => Math.round(Number(value) || 0);

function normalizeQuestion(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
}

function parseMoneyAmount(raw, unit = '') {
  const separators = (raw.match(/[.,]/g) || []).length;
  const lastGroup = raw.split(/[.,]/).at(-1) || '';
  const isGroupedAmount = separators > 1 || (separators === 1 && lastGroup.length === 3);
  const amount = Number(isGroupedAmount ? raw.replace(/[.,]/g, '') : raw.replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const multiplier = ['trieu', 'tr'].includes(unit)
    ? 1_000_000
    : ['nghin', 'ngan', 'k'].includes(unit) ? 1_000 : 1;
  return Math.round(amount * multiplier);
}

function parseQuestionMoney(question) {
  const normalized = normalizeQuestion(question);
  const range = normalized.match(/\b(?:tu|from)\s+(\d[\d.,]*)\s*(trieu|tr|nghin|ngan|k|vnd|dong|d)?\s+(?:den|toi|to)\s+(\d[\d.,]*)\s*(trieu|tr|nghin|ngan|k|vnd|dong|d)?\b/);
  if (range) {
    const lowerUnit = range[2] || range[4] || '';
    const upperUnit = range[4] || range[2] || '';
    return {
      amount: parseMoneyAmount(range[3], upperUnit),
      range: [parseMoneyAmount(range[1], lowerUnit), parseMoneyAmount(range[3], upperUnit)]
    };
  }
  const withUnit = [...normalized.matchAll(/\b(\d[\d.,]*)\s*(trieu|tr|nghin|ngan|k|vnd|dong|d)\b/g)];
  const match = withUnit.at(-1);
  if (match) return { amount: parseMoneyAmount(match[1], match[2]), range: null };

  // Bare numbers are prices only when attached to an explicit price/filter
  // marker. Otherwise CPU/GPU model numbers (for example Ryzen 7 7700X) were
  // incorrectly treated as a budget and short-circuited the AI answer.
  const explicitAmount = normalized.match(/\b(?:gia|duoi|tren|nho hon|lon hon|it nhat|toi da|khong qua|tam|khoang|ngan sach|budget|under|over|below|above|tu|from)\s+(?:(?:la|toi|den|muc)\s+)?(\d[\d.,]*)\b/);
  if (!explicitAmount) return { amount: null, range: null };
  return { amount: parseMoneyAmount(explicitAmount[1]), range: null };
}

function catalogTypeFromQuestion(question) {
  const normalized = normalizeQuestion(question);
  const matches = [
    ['GPU', /\b(gpu|vga|rtx|gtx|radeon|card man hinh|card do hoa)\b/],
    ['CPU', /\b(cpu|ryzen|xeon|processor|bo vi xu ly)\b/],
    ['MAINBOARD', /\b(mainboard|motherboard|bo mach chu)\b/],
    ['RAM', /\b(ram|ddr[45]?|memory|bo nho ram)\b/],
    ['SSD', /\b(ssd|nvme|m\.2|o cung the ran)\b/],
    ['PSU', /\b(psu|power supply|nguon may tinh)\b/],
    ['CASE', /\b(case|vo may|thung may)\b/],
    ['TẢN NHIỆT', /\b(tan nhiet|cpu cooler|cooler|aio)\b/]
  ].filter(([, pattern]) => pattern.test(normalized));
  return matches.length === 1 ? matches[0][0] : null;
}

function formatCatalogQuestionAnswer(question, catalog) {
  const sourceText = Array.isArray(question)
    ? question.map((part) => typeof part === 'string' ? part : String(part?.text || '')).join(' ')
    : String(question || '');
  const normalized = normalizeQuestion(sourceText);
  const type = catalogTypeFromQuestion(sourceText);
  if (!type) return null;

  const moneyQuery = parseQuestionMoney(sourceText);
  const hasComparison = /\b(duoi|tren|nho hon|lon hon|it hon|it nhat|toi da|khong qua|tam|khoang|ngan sach|gia|gia ca|under|over|below)\b|<=|>=|[<>]/.test(normalized);
  const hasListingIntent = /\b(bao nhieu|liet ke|danh sach|goi y|tim|co nhung|cac loai|gia|duoi|tren|toi da|khong qua|tam|khoang|ngan sach|under|below)\b|<=|>=|[<>]/.test(normalized)
    || moneyQuery.amount != null;
  if (!hasComparison && !hasListingIntent) return null;

  const amount = moneyQuery.amount;
  const maximum = /\b(duoi|nho hon|it hon|toi da|khong qua|be hon|tam|khoang|ngan sach|under|below)\b|</.test(normalized)
    || (amount != null && !/\b(tren|lon hon|it nhat|khong duoi|tu)\b|>/.test(normalized) && !/\b(?:rtx|gtx|rx)\s*\d{3,4}/.test(normalized));
  const minimum = /\b(tren|lon hon|it nhat|khong duoi|over|above)\b|\btu\s+\d|>/.test(normalized);
  const modelMatch = normalized.match(/\b(?:rtx|gtx|rx)\s*\d{3,4}(?:\s*(?:ti|super|xt))?\b/)
    || normalized.match(/\b\d{3,4}\s*(?:ti|super|xt)\b/);
  const modelTerms = modelMatch?.[0].replace(/\s+/g, ' ').trim();
  let results = catalog.filter((item) => item.type === type && Number(item.price) > 0);
  if (modelTerms) {
    const model = normalizeQuestion(modelTerms).replace(/\s+/g, '');
    results = results.filter((item) => normalizeQuestion(item.name).replace(/\s+/g, '').includes(model));
  }
  if (moneyQuery.range?.[0] && moneyQuery.range?.[1]) {
    const [lower, upper] = moneyQuery.range;
    results = results.filter((item) => Number(item.price) >= lower && Number(item.price) <= upper);
  } else if (amount && maximum && minimum) {
    results = results.filter((item) => Number(item.price) === amount);
  } else if (amount && maximum) {
    const exactPriceSearch = Boolean(modelTerms) && !/\b(duoi|nho hon|it hon|toi da|khong qua|under|below)\b|</.test(normalized);
    results = results.filter((item) => exactPriceSearch
      ? Math.abs(Number(item.price) - amount) <= amount * 0.05
      : Number(item.price) <= amount);
  } else if (amount && minimum) results = results.filter((item) => Number(item.price) >= amount);
  results.sort((a, b) => Number(a.price) - Number(b.price) || String(a.name).localeCompare(String(b.name), 'vi'));

  const requestedCount = normalized.match(/\b(?:liet ke|goi y|chon|dua ra|cho toi|top|co)\s+(\d{1,2})\b/)
    || normalized.match(/\b(\d{1,2})\s+(?:gpu|vga|card|mau|lua chon|san pham)\b/);
  const requestedLimit = requestedCount ? Number(requestedCount[1]) : null;
  const displayLimit = requestedLimit > 0 && requestedLimit <= 12 ? requestedLimit : 12;

  const labelByType = {
    GPU: 'GPU', CPU: 'CPU', MAINBOARD: 'mainboard', RAM: 'RAM', SSD: 'SSD',
    PSU: 'nguồn máy tính', CASE: 'case', 'TẢN NHIỆT': 'tản nhiệt'
  };
  const qualifier = moneyQuery.range?.[0] && moneyQuery.range?.[1]
    ? ` trong khoảng ${money(moneyQuery.range[0]).toLocaleString('vi-VN')}–${money(moneyQuery.range[1]).toLocaleString('vi-VN')} ₫`
    : amount && maximum && minimum
      ? ` quanh mốc ${money(amount).toLocaleString('vi-VN')} ₫`
      : amount && maximum
    ? ` có giá không quá ${money(amount).toLocaleString('vi-VN')} ₫`
    : amount && minimum
      ? ` có giá từ ${money(amount).toLocaleString('vi-VN')} ₫`
      : modelTerms ? ` thuộc dòng ${modelTerms.toUpperCase()}` : '';
  const count = results.length;
  const shown = results.slice(0, displayLimit);
  const lines = shown.map((item, index) => {
    const price = `${money(item.price).toLocaleString('vi-VN')} ₫`;
    const source = item.priceSource === 'market' ? 'giá thị trường SQL' : 'giá ước tính trong catalog SQL';
    return `${index + 1}. ${item.name} — ${price} (${source})`;
  });
  const noResult = count === 0
    ? `SQL hiện chưa có ${labelByType[type]}${qualifier} trong catalog giá của khu vực này.`
    : `SQL tìm thấy ${count} ${labelByType[type]}${qualifier}${requestedLimit && count > requestedLimit ? `; dưới đây là ${shown.length} lựa chọn theo giá tăng dần` : ''}.`;
  const list = count ? `\n${lines.join('\n')}${count > shown.length ? `\n… còn ${count - shown.length} sản phẩm.` : ''}` : '';
  const followUp = count
    ? '\nBạn ưu tiên hiệu năng, mức điện tiêu thụ hay giá thấp nhất để mình lọc tiếp?'
    : '\nBạn có thể tăng/giảm mốc ngân sách hoặc cho biết khu vực để mình tìm lại.';
  return `${noResult}${list}${followUp}`;
}

function catalogPromptSelection(catalog, messages = [], activeBuild = null, limit = 32) {
  const userText = messages
    .filter((message) => message?.role === 'user')
    .slice(-3)
    .map((message) => String(message.content || ''))
    .join(' ')
    .toLowerCase();
  const tokens = userText.split(/[^a-z0-9]+/i).filter((token) => token.length >= 3);
  const typeTerms = new Map([
    ['GPU', ['gpu', 'rtx', 'geforce', 'radeon', 'arc', 'vga']],
    ['CPU', ['cpu', 'ryzen', 'intel', 'xeon', 'processor']],
    ['MAINBOARD', ['mainboard', 'motherboard', 'bo mach', 'b650', 'x670', 'am5', 'lga']],
    ['RAM', ['ram', 'ddr4', 'ddr5', 'memory']],
    ['SSD', ['ssd', 'nvme', 'm.2']],
    ['PSU', ['psu', 'nguon', 'nguồn', 'watt']],
    ['CASE', ['case', 'vo may', 'vỏ máy']],
    ['TẢN NHIỆT', ['tan nhiet', 'tản nhiệt', 'cooler', 'aio']]
  ]);
  const requestedTypes = new Set();
  for (const [type, terms] of typeTerms) {
    if (terms.some((term) => userText.includes(term))) requestedTypes.add(type);
  }
  const ranked = catalog.map((item) => {
    const name = String(item.name || '').toLowerCase();
    const id = String(item.id || '').toLowerCase();
    let score = requestedTypes.has(item.type) ? 4 : 0;
    if (name && userText.includes(name)) score += 100;
    if (id && userText.includes(id)) score += 100;
    for (const token of tokens) {
      if (name.includes(token) || id.includes(token)) score += 8;
    }
    if (hasMarketProductPrice(item)) score += 1;
    return { item, score };
  }).sort((a, b) => b.score - a.score || Number(a.item.price) - Number(b.item.price));

  const selected = new Map();
  const add = (item) => {
    if (item?.id && selected.size < limit) selected.set(item.id, item);
  };
  if (activeBuild?.components) {
    for (const productId of Object.values(activeBuild.components)) {
      add(catalog.find((item) => item.id === productId));
    }
  }
  const typesToSeed = requestedTypes.size ? requestedTypes : new Set([...typeTerms.keys()]);
  for (const type of typesToSeed) {
    for (const { item } of ranked.filter(({ item }) => item.type === type).slice(0, 3)) add(item);
  }
  for (const { item } of ranked) {
    if (selected.size >= limit) break;
    add(item);
  }
  return [...selected.values()];
}

function pcKnowledgePrompt(catalog, areaId, examples = [], activeBuild = null, messages = [], externalReferences = []) {
  const facts = catalogPromptSelection(catalog, messages, activeBuild).map(({ id: productId, type, name, price, priceSource, power, watts, socket, ram, form, length, gpuLength, recommendedPsuW, recommendedPsuSource }) => ({
    id: productId, type, name, price: Number(price), priceSource, power, watts, socket, ram, form, length, gpuLength, recommendedPsuW, recommendedPsuSource
  }));
  const examplesText = examples.map((item) => `Chủ đề: ${item.topic}\nNgười dùng: ${item.userPrompt}\nCách trả lời: ${item.assistantResponse}`).join('\n\n');
  const buildParts = activeBuild
    ? Object.entries(activeBuild.components || {}).map(([type, productId]) => catalog.find((item) => item.id === productId && item.type === type)).filter(Boolean)
    : [];
  const buildPower = activeBuild ? powerAssessment(buildParts) : null;
  const buildText = activeBuild
    ? `Build SQL gần nhất và số điện đã tính sẵn (không tự tính lại): ${JSON.stringify({ name: activeBuild.name, budget: activeBuild.budget, components: buildParts.map((item) => ({ type: item.type, name: item.name, powerTdpW: Number(item.power || 0), psuCapacityW: Number(item.watts || 0), gpuManufacturerPsuW: item.recommendedPsuW || null })), power: buildPower, totalPrice: buildParts.reduce((sum, item) => sum + Number(item.price || 0), 0) })}`
    : 'Tài khoản chưa có build SQL hiện tại.';
  const referenceText = externalReferences.length
    ? externalReferences.slice(0, 5).map((item) => {
      let specs = item.specsJson;
      if (typeof specs === 'string') {
        try { specs = JSON.parse(specs); } catch { specs = { parseError: true }; }
      }
      const knownLimits = [];
      if (item.category === 'cpu' && item.sourceDataset === 'iBlessi/pc-builder-parts') {
        if (/^AMD\b/i.test(item.name || '')) {
          knownLimits.push('Danh sách supported_chipsets của snapshot AMD có thể thiếu chipset; B650E có trong danh sách của AMD cho Ryzen 5 7600 và Ryzen 9 9950X3D2, còn A620A không được các trang này liệt kê. Không khẳng định hỗ trợ nếu chưa kiểm tra trang hãng bo mạch và BIOS.');
        }
        if (/^Intel\b/i.test(item.name || '')) {
          knownLimits.push('Trường tdp_w của snapshot Intel không được chuẩn hóa giữa Processor Base Power và Maximum Turbo Power; không gọi nó là TDP hoặc dùng để tính PSU, hãy kiểm tra thông số Intel theo SKU.');
        }
        if (/Intel Core i[79]-14\d{3}/i.test(item.name || '')) {
          knownLimits.push('Với Intel Core thế hệ 14, ram_type DDR5 không loại trừ DDR4; danh sách chipset snapshot thiếu họ Intel 600-series và bo mạch có thể cần BIOS cập nhật. RAM/chipset thực tế phụ thuộc bo mạch cụ thể.');
        }
      }
      if (item.category === 'motherboard' && item.sourceDataset === 'docyx/pc-part-dataset') {
        if (/^ASRock B450 Steel Legend$/i.test(item.name || '') && Number(specs?.max_memory) === 64) {
          knownLimits.push('Snapshot 2025 ghi bo mạch ASRock B450 Steel Legend tối đa 64 GB; trang hãng hiện ghi 128 GB. Dùng 128 GB khi trả lời thông số hiện hành. Nguồn hãng: https://www.asrock.com/MB/AMD/B450%20Steel%20Legend/index.asp.');
        }
        if (/^ASRock Z790 Nova WiFi$/i.test(item.name || '') && Number(specs?.max_memory) === 192) {
          knownLimits.push('Snapshot 2025 ghi tối đa 192 GB; trang hãng ASRock hiện ghi 256 GB cho Z790 Nova WiFi. Dùng 256 GB khi trả lời thông số hiện hành. Nguồn hãng: https://asrock.com/mb/overview.asp?Model=Z790+Nova+WiFi.');
        }
        if (/^Gigabyte B650 AORUS ELITE AX$/i.test(item.name || '') && Number(specs?.max_memory) === 192) {
          knownLimits.push('Snapshot 2025 ghi tối đa 192 GB; thông số Gigabyte hiện hành ghi 256 GB cho rev. 1.0/1.1 và rev. 1.2. Snapshot không lưu revision bo mạch, nên cần kiểm tra revision in trên PCB trước khi kết luận chính xác cho thiết bị cụ thể. Nguồn hãng rev. 1.0/1.1: https://www.gigabyte.com/se/Motherboard/B650-AORUS-ELITE-AX-rev-10-11/sp; rev. 1.2: https://www.gigabyte.com/Motherboard/B650-AORUS-ELITE-AX-rev-12/sp.');
        }
        if (/^MSI PRO B850M-A WIFI$/i.test(item.name || '') && Number(specs?.max_memory) === 128) {
          knownLimits.push('Snapshot 2025 ghi tối đa 128 GB; trang MSI hiện ghi 256 GB cho PRO B850M-A WIFI. Dùng 256 GB khi trả lời thông số hiện hành. Nguồn hãng: https://www.msi.com/Motherboard/PRO-B850M-A-WIFI/Specification.');
        }
        if (/^Gigabyte Z890 AORUS TACHYON ICE$/i.test(item.name || '') && Number(specs?.max_memory) === 256) {
          knownLimits.push('Snapshot 2025 ghi tối đa 256 GB; trang Gigabyte hiện ghi 128 GB với 2 khe DDR5, tối đa 64 GB mỗi khe. Dùng 128 GB khi trả lời thông số hiện hành. Nguồn hãng: https://www.gigabyte.com/Motherboard/Z890-AORUS-TACHYON-ICE/sp.');
        }
        if (/^Asus B850M MAX GAMING WIFI$/i.test(item.name || '') && /^ATX$/i.test(String(specs?.form_factor || ''))) {
          knownLimits.push('Snapshot ghi form factor ATX, nhưng thông số ASUS xác nhận bo mạch này là mATX 24,4 × 24,4 cm. Dùng mATX khi kiểm tra kích thước case. Nguồn hãng: https://www.asus.com/uk/motherboards-components/motherboards/others/b850m-max-gaming-wifi/techspec/.');
        }
      }
      if (item.category === 'gpu' && item.sourceDataset === 'iBlessi/pc-builder-parts') {
        if (/RX 7800 XT/i.test(item.name || '')) {
          knownLimits.push('Snapshot ghi tgp_w 263 W, nhưng trang hãng Sapphire PULSE RX 7800 XT hiện ghi 266 W Typical Board Power. Không trích 263 W như giá trị đã xác minh.');
        }
        if (/RX 7700 XT/i.test(item.name || '') && Number(specs?.length_mm) === 266) {
          knownLimits.push('Chiều dài snapshot là 266 mm; trang ASRock Challenger RX 7700 XT ghi 267 mm. Dùng thông số trang hãng khi kiểm tra khoảng hở case.');
        }
        if (/RX 7900 XTX|RX 7900 GRE/i.test(item.name || '')) {
          knownLimits.push('Trang hãng được liên kết xác nhận model/kích thước nhưng không cung cấp giá trị TGP/Typical Board Power tương ứng trong thông số đã đối chiếu; không coi tgp_w của snapshot là đã xác minh.');
        }
        if (/RX 7900 GRE/i.test(item.name || '')) {
          knownLimits.push('Với PowerColor Fighter RX 7900 GRE, 303 mm là kích thước khi có bracket; thân card dài 290 mm. Snapshot không ghi điều kiện của số đo, nên kiểm tra khoảng hở case theo đúng cách lắp.');
        }
      }
      if (item.category === 'gpu'
        && item.sourceDataset === 'docyx/pc-part-dataset'
        && /MAXSUN iCraft/i.test(item.name || '')
        && /Arc B580/i.test(String(specs?.chipset || ''))
        && Number(specs?.length) === 241) {
        knownLimits.push('Snapshot PCPartPicker ghi chiều dài 241 mm, nhưng thông số chính thức MAXSUN Intel Arc B580 iCraft 12G xác nhận kích thước 315 × 128 × 44 mm. Dùng 315 mm để kiểm tra khoảng hở case; không trình bày 241 mm là kích thước đã xác minh. Nguồn hãng: https://www.maxsun.com.cn/2024/1204/6346.html.');
      }
      if (item.category === 'gpu'
        && item.sourceDataset === 'docyx/pc-part-dataset'
        && /^XFX Mercury$/i.test(item.name || '')
        && /Radeon RX 9070 XT/i.test(String(specs?.chipset || ''))
        && Number(specs?.core_clock) === 1870
        && Number(specs?.boost_clock) === 3100) {
        knownLimits.push('Bản ghi XFX Mercury khớp biến thể RX-97TMERCB9; XFX hiện công bố base clock 1660 MHz, game clock 2400 MHz và boost clock 2970 MHz. Không trình bày 1870/3100 MHz trong snapshot như xung đã xác minh; mức 3100 MHz thuộc một số biến thể OC khác. Nguồn hãng đúng mã: https://www.xfxforce.com/shop/xfx-mercury-amd-radeon-rx-9070xt-gaming-edition?pn=RX-97TMERCB9.');
      }
      if (item.category === 'case' && item.sourceDataset === 'iBlessi/pc-builder-parts') {
        if (/MasterBox Q300L/i.test(item.name || '') && Number(specs?.max_cpu_cooler_mm) === 157) {
          knownLimits.push('Snapshot ghi giới hạn tản CPU 157 mm; trang Cooler Master cho đúng model MCB-Q300L-KANN-S00 ghi 159 mm. Không trình bày 157 mm là thông số hãng đã xác nhận.');
        }
        if (/NR200/i.test(item.name || '')) {
          knownLimits.push('MasterBox NR200 hỗ trợ Mini-DTX ngoài Mini-ITX; giới hạn tản CPU là 155 mm khi lắp GPU ngang nhưng giảm còn 76 mm khi lắp GPU dọc. Kiểm tra hướng GPU trước khi kết luận tương thích.');
        }
        if (/Fractal Design Ridge/i.test(item.name || '') && Number(specs?.max_gpu_length_mm) === 325) {
          knownLimits.push('Mức 325 mm của Ridge áp dụng khi lắp SSD ở vị trí trước phía trên; bỏ SSD thì GPU có thể dài đến 335 mm. Với hai quạt bên đi kèm, độ dày GPU tối đa là 57 mm.');
        }
        if (/Fractal Design Terra/i.test(item.name || '')) {
          knownLimits.push('Terra có spine chỉnh được: chiều cao tản CPU thay đổi từ 48 đến 77 mm; khoảng trống độ dày GPU cũng đổi theo vị trí spine và bề ngang GPU. Không coi các giới hạn CPU/GPU trong snapshot là tổ hợp tự động tương thích; cần đối chiếu chiều rộng, độ dày GPU và vị trí spine.');
        }
        if (/Montech XR/i.test(item.name || '') && Array.isArray(specs?.supports_form_factors) && specs.supports_form_factors.length === 1) {
          knownLimits.push('Trang MONTECH xác nhận XR hỗ trợ ATX, Micro-ATX và Mini-ITX; mảng supports_form_factors của snapshot chỉ liệt kê ATX nên chưa đầy đủ.');
        }
        if (/NZXT H5 Flow \(2024/i.test(item.name || '')) {
          knownLimits.push('NZXT H5 Flow 2024 hỗ trợ thêm E-ATX có bề rộng tối đa 277 mm; mảng form factor snapshot không liệt kê E-ATX.');
        }
        if (/Thermaltake View 270 Plus TG ARGB/i.test(item.name || '')) {
          knownLimits.push('Thermaltake View 270 Plus TG ARGB mã CA-1Y7-00M1WN-01 hỗ trợ thêm E-ATX; mảng form factor snapshot không liệt kê E-ATX.');
        }
      }
      if (item.category === 'case' && item.sourceDataset === 'docyx/pc-part-dataset') {
        if (/^Antec C8 Curve Wood$/i.test(item.name || '') && /^ATX Mid Tower$/i.test(String(specs?.type || ''))) {
          knownLimits.push('Snapshot 2025 ghi ATX Mid Tower, nhưng thông số Antec hiện xác định C8 Curve Wood là Full Tower; bo mạch hỗ trợ E-ATX tối đa 280 mm, ATX, Micro-ATX và ITX. Dùng phân loại Full Tower khi trả lời thông số hiện hành. Nguồn hãng: https://www.antec.com/product/case/c8-curve-wood.');
        }
        if (/^Antec FLUX SE$/i.test(item.name || '') && /^Tempered Glass$/i.test(String(specs?.side_panel || ''))) {
          knownLimits.push('Snapshot ghi side panel là Tempered Glass, nhưng trang Antec hiện mô tả cả hai mặt bên là tấm cách âm, không phải kính trong. Không nói case có cửa kính. Nguồn hãng: https://www.antec.com/product/case/flux-se.');
        }
        if (/^CiT Range$/i.test(item.name || '')
          && /^Black$/i.test(String(specs?.color || ''))
          && /^ATX Mid Tower$/i.test(String(specs?.type || ''))) {
          knownLimits.push('Snapshot ghi ATX Mid Tower; các listing cùng mã CIT-RANGE-B/EAN 5055492414359 xác nhận đây là case Micro-ATX, hỗ trợ main Micro-ATX và Mini-ITX. Không kết luận lắp được main ATX từ tên loại trong snapshot. Nguồn sản phẩm: https://www.pcbelfast.co.uk/product/cit-range-black-matx-gaming-case-with-tempered-glass-front-and-side-panels-with-3-x-cit-celsius-dual-ring-infinity-fans-bundled/; https://www.cclonline.com/cit-range-b-cit-range-mid-tower-gaming-case-black-502430/.');
        }
        if (/^Silverstone RM52$/i.test(item.name || '') && /^ATX Full Tower$/i.test(String(specs?.type || ''))) {
          knownLimits.push('Snapshot ghi ATX Full Tower, nhưng tài liệu SilverStone xác định RM52 là khung rackmount 5U. Tài liệu còn liệt kê 2 vị trí 3.5 inch chính và cặp vị trí phụ gắn với khay PSU SFX; cần kiểm tra cấu hình lắp ổ/PSU trước khi khẳng định tổng số khay. Dùng 5U rackmount khi mô tả loại case. Tài liệu hãng: https://gzhls.at/blob/ldb/8/2/f/a/931996b4b944c6a5d37b47eaa36d94566444.pdf.');
        }
      }
      if (item.category === 'psu' && item.sourceDataset === 'iBlessi/pc-builder-parts') {
        if (/^ATX 3\.[01]$/i.test(String(specs?.form_factor || ''))) {
          knownLimits.push('Trong snapshot, form_factor ghi ATX 3.x là chuẩn nguồn, không phải kích cỡ vật lý ATX. Kiểm tra kích cỡ ATX/SFX và chiều dài PSU theo đúng model trước khi xác nhận lắp vừa case.');
        }
        if (/MPG A850GS PCIE5/i.test(item.name || '') && Number(specs?.pcie_5_connectors) === 2) {
          knownLimits.push('MSI dùng cụm từ Dual-native 12V-2x6, còn bảng kết nối GPU liệt kê một đầu 12V-2x6; số 2 trong snapshot chưa định nghĩa phía nào của cáp đang được đếm. Không kết luận PSU có hai đầu cấp GPU; kiểm tra sơ đồ cáp đúng model.');
        }
      }
      return JSON.stringify({
        category: item.category,
        name: item.name,
        specs,
        knownLimits: knownLimits.length ? knownLimits : undefined,
        sourceDataset: item.sourceDataset,
        sourceUrl: item.sourceUrl,
        sourceCommit: item.sourceCommit,
        snapshotDate: item.snapshotDate,
        license: item.license
      });
    }).join('\n')
    : 'SQL không tìm thấy bản ghi tham khảo tĩnh nào khớp mã sản phẩm trong câu hỏi.';
  const catalogKnownLimits = catalog.some((item) => item.id === 'gpu-4060-msi')
    ? 'Datasheet MSI cho RTX 4060 Ventus 2X Black ghi mức tiêu thụ điện là 115 W hoặc 120 W. SQL lưu 120 W làm cận trên bảo thủ cho ước tính tải; khi hỏi thông số của riêng card, nêu cả hai số theo datasheet và không gọi 120 W là mức tiêu thụ cố định.'
    : null;
  return [
    'Bạn là PCBuild Coach, trợ lý CHỈ phục vụ cấu hình, linh kiện, nguồn, tương thích, nâng cấp, khắc phục lỗi PC và nhận diện sản phẩm PC.',
    'Luôn trả lời bằng tiếng Việt, ngắn gọn, nêu kết luận trước rồi mới nêu lý do. Nếu câu hỏi ngoài PC, từ chối lịch sự và hướng người dùng về PC.',
    'Catalog vận hành trong dbo.products, giá trong dbo.market, build và mức PSU là nguồn chuẩn duy nhất cho câu trả lời hiện hành của ứng dụng. Bảng dbo.ai_external_parts_reference chỉ là snapshot tham khảo tĩnh, có thể cũ/thiếu/sai; chỉ dùng khi người dùng hỏi rõ về bộ tham khảo, luôn nêu nguồn và ngày snapshot. Không lấy bảng tham khảo để khẳng định sản phẩm đang có trong catalog, giá hiện tại hoặc tương thích của build; nếu xung đột, dữ liệu vận hành SQL được ưu tiên.',
    'Nếu bản ghi tham khảo có trường knownLimits, phải giữ nguyên các điều kiện đó trong câu trả lời và không trình bày giá trị bị nêu là sai lệch/thiếu/không chuẩn hóa như thông số đã xác minh.',
    'Khi đánh giá PSU, chỉ chép số từ powerAssessment: estimatedLoadW là tải; recommendedPsuW là mức đề nghị hệ thống; selectedPsuW là PSU đã chọn; marginW là chênh so với recommendedPsuW; marginFromLoadW là chênh so với tải; marginVsManufacturerW là chênh so với mức hãng. Dấu dương là dư, dấu âm là thiếu. Nếu manufacturerMinimumW hoặc marginVsManufacturerW null thì SQL không có mức hãng: không được ghi một con số dưới nhãn “PSU hãng khuyến nghị” và không được nêu số dư/thiếu theo hãng. Không lấy recommendedPsuW hay marginW thay cho dữ liệu hãng. Không tự tính lại, đổi định nghĩa, thêm phần trăm hoặc nhận xét ngoài dữ liệu.',
    'Khi đánh giá tương thích: chỉ kết luận những cặp có đủ thông số SQL; linh kiện hoặc thông số còn thiếu phải ghi “chưa kiểm tra/chưa đủ dữ liệu”, tuyệt đối không gọi là đạt. Socket dùng để so CPU với mainboard và tản nhiệt; GPU KHÔNG dùng socket CPU. Khi tư vấn nâng cấp GPU, kiểm tra khe PCIe trên mainboard, chiều dài GPU với khoảng trống case, công suất và đầu cấp điện PSU nếu SQL có dữ liệu. Không có mã/số liệu thì hỏi người dùng, không bịa thông số hay mã linh kiện.',
    'Khi tư vấn tương thích hoặc nâng cấp, trả lời đúng câu hỏi trước; nếu người dùng hỏi cần cung cấp gì, chỉ hỏi tên/mã model chính xác của linh kiện liên quan. Chỉ nêu ví dụ ID nếu ID đó hiện rõ trong catalog SQL được đưa vào ngữ cảnh.',
    'Khi quét ảnh: chỉ xác nhận model khi khớp catalog SQL; nếu ảnh mờ hoặc chưa chắc, nói rõ và không tự tạo mã sản phẩm.',
    'Nếu chưa thể kết luận từ SQL, nêu rõ thông số nào còn thiếu và hỏi người dùng cung cấp model; không thay phần thiếu bằng phỏng đoán hoặc mã linh kiện ví dụ không có trong catalog.',
    `Bản ghi tham khảo tĩnh đã đọc từ SQL (không phải catalog vận hành):\n${referenceText}`,
    `Ví dụ hướng dẫn đã duyệt từ SQL:\n${examplesText || 'Không có ví dụ bổ sung.'}`,
    buildText,
    ...(catalogKnownLimits ? [catalogKnownLimits] : []),
    `Khu vực tài khoản: ${areaId}. Catalog SQL rút gọn theo câu hỏi: ${JSON.stringify(facts)}`
  ].join('\n\n');
}

function psuRatedWatts(item) {
  const explicit = Number(item?.watts);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const match = String(item?.name || '').match(/\b(\d{3,4})\s*W\b/i);
  return match ? Number(match[1]) : 0;
}

function normalizeFormFactor(value) {
  const normalized = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (/e ?atx|extended atx/.test(normalized)) return 'eatx';
  if (/micro ?atx|\bmatx\b/.test(normalized)) return 'matx';
  if (/mini ?itx|\bitx\b/.test(normalized)) return 'itx';
  if (/\batx\b/.test(normalized)) return 'atx';
  return normalized;
}

function caseSupportsBoardForm(caseForm, boardForm) {
  const box = normalizeFormFactor(caseForm);
  const board = normalizeFormFactor(boardForm);
  const supportedBoards = {
    eatx: ['eatx', 'atx', 'matx', 'itx'],
    atx: ['atx', 'matx', 'itx'],
    matx: ['matx', 'itx'],
    itx: ['itx']
  };
  return Boolean(box && board && supportedBoards[box]?.includes(board));
}

function powerAssessment(items) {
  const selected = items.filter(Boolean);
  const estimatedLoadW = selected.filter((item) => item.type !== 'PSU')
    .reduce((sum, item) => sum + Math.max(0, Number(item.power || 0)), 0);
  const gpus = selected.filter((item) => item.type === 'GPU');
  const manufacturerMinimumW = gpus.reduce((maximum, gpu) => Math.max(maximum, Number(gpu.recommendedPsuW || 0)), 0);
  const calculatedMinimumW = selected.length ? Math.ceil((estimatedLoadW * 1.3 + 100) / 50) * 50 : 0;
  const recommendedPsuW = selected.length ? Math.max(450, calculatedMinimumW, manufacturerMinimumW) : 0;
  const selectedPsu = selected.filter((item) => item.type === 'PSU').sort((a, b) => psuRatedWatts(a) - psuRatedWatts(b))[0] || null;
  const selectedPsuW = selectedPsu ? psuRatedWatts(selectedPsu) || null : null;
  const sourceEntry = gpus.find((gpu) => gpu.recommendedPsuW && gpu.recommendedPsuSource);
  return {
    estimatedLoadW,
    calculatedMinimumW,
    manufacturerMinimumW: manufacturerMinimumW || null,
    manufacturerGpuNames: gpus.filter((gpu) => gpu.recommendedPsuW).map((gpu) => gpu.name),
    manufacturerSources: [...new Set(gpus.map((gpu) => gpu.recommendedPsuSource).filter(Boolean))],
    recommendedPsuW,
    selectedPsuW,
    selectedPsuName: selectedPsu?.name || null,
    marginW: selectedPsuW == null ? null : selectedPsuW - recommendedPsuW,
    marginFromLoadW: selectedPsuW == null ? null : selectedPsuW - estimatedLoadW,
    marginVsManufacturerW: selectedPsuW == null || !manufacturerMinimumW ? null : selectedPsuW - manufacturerMinimumW,
    sourceEntry: sourceEntry ? { gpuName: sourceEntry.name, url: sourceEntry.recommendedPsuSource } : null,
    method: !selected.length
      ? 'Chưa chọn linh kiện; chưa tính công suất.'
      : manufacturerMinimumW
      ? 'max(mức PSU tối thiểu trong SQL của GPU, tải CPU/GPU × 1,3 + 100W dự phòng, 450W)'
      : 'max(tải CPU/GPU × 1,3 + 100W dự phòng, 450W)'
  };
}

function formatBuildPowerSummary(build, catalog) {
  const components = Object.entries(build.components || {})
    .map(([type, productId]) => catalog.find((item) => item.id === productId && item.type === type))
    .filter(Boolean);
  const power = powerAssessment(components);
  const formatMargin = (margin) => margin == null
    ? 'chưa đủ dữ liệu để tính'
    : margin >= 0 ? `dư ${margin} W` : `thiếu ${Math.abs(margin)} W`;
  const selected = power.selectedPsuW == null
    ? 'Chưa chọn PSU trong build SQL.'
    : `PSU đang chọn: ${power.selectedPsuName} (${power.selectedPsuW} W).`;
  const manufacturer = power.manufacturerMinimumW == null
    ? 'Mức PSU hãng khuyến nghị: SQL chưa có dữ liệu cho GPU trong build.'
    : `Mức PSU hãng khuyến nghị: ${power.manufacturerMinimumW} W${power.manufacturerGpuNames.length ? ` (${power.manufacturerGpuNames.join(', ')})` : ''}.`;
  const manufacturerMargin = power.marginVsManufacturerW == null
    ? 'Dư/thiếu so với mức hãng: chưa đủ dữ liệu để tính.'
    : `Dư/thiếu so với mức hãng: ${formatMargin(power.marginVsManufacturerW)}.`;
  return [
    `Theo build “${build.name}” trong SQL:`,
    `Tải CPU/GPU ước tính: ${power.estimatedLoadW} W.`,
    manufacturer,
    `Mức PSU hệ thống đề nghị: ${power.recommendedPsuW} W.`,
    selected,
    `Dư/thiếu so với mức hệ thống đề nghị: ${formatMargin(power.marginW)}.`,
    manufacturerMargin,
    `Chênh so với tải ước tính: ${formatMargin(power.marginFromLoadW)}; đây không phải mức PSU hãng khuyến nghị.`
  ].join('\n');
}

function isPowerQuestion(messages) {
  const lastUserMessage = [...messages].reverse().find((message) => message?.role === 'user');
  const content = Array.isArray(lastUserMessage?.content)
    ? lastUserMessage.content.map((part) => part?.text || '').join(' ')
    : String(lastUserMessage?.content || '');
  return /psu|nguồn|nguon|watt|công suất|cong suat/i.test(content);
}

function buildPurposeWeights(purpose) {
  const text = normalizeQuestion(purpose);
  if (/game|gaming|esport|stream/.test(text)) {
    return { CPU: 0.2, MAINBOARD: 0.06, GPU: 0.38, RAM: 0.1, SSD: 0.08, PSU: 0.08, CASE: 0.06, 'TẢN NHIỆT': 0.04 };
  }
  if (/render|dung phim|video|do hoa|3d|sang tao/.test(text)) {
    return { CPU: 0.24, MAINBOARD: 0.06, GPU: 0.28, RAM: 0.16, SSD: 0.12, PSU: 0.06, CASE: 0.04, 'TẢN NHIỆT': 0.04 };
  }
  if (/lap trinh|program|van phong|office|hoc tap|workstation/.test(text)) {
    return { CPU: 0.28, MAINBOARD: 0.06, GPU: 0.14, RAM: 0.2, SSD: 0.16, PSU: 0.06, CASE: 0.06, 'TẢN NHIỆT': 0.04 };
  }
  return { CPU: 0.2, MAINBOARD: 0.08, GPU: 0.22, RAM: 0.12, SSD: 0.12, PSU: 0.1, CASE: 0.08, 'TẢN NHIỆT': 0.08 };
}

function selectSqlBuild(catalog, budget, purpose, areaId, pinnedComponents = {}, options = {}) {
  const weights = buildPurposeWeights(purpose);
  const candidatesByType = new Map();
  for (const type of componentTypes) {
    const pinnedId = pinnedComponents[type];
    const available = catalog
      .filter((item) => item.type === type && hasUsableProductPrice(item))
      .sort((a, b) => Number(a.price) - Number(b.price));
    const choices = pinnedId
      ? available.filter((item) => item.id === String(pinnedId))
      : available.slice(0, 12);
    if (!choices.length) return null;
    candidatesByType.set(type, choices);
  }

  const rankScore = new Map();
  for (const [type, choices] of candidatesByType) {
    choices.forEach((item, index) => {
      const position = choices.length < 2 ? 0.5 : index / (choices.length - 1);
      rankScore.set(`${type}:${item.id}`, position);
    });
  }
  const minRemaining = new Array(componentTypes.length + 1).fill(0);
  for (let index = componentTypes.length - 1; index >= 0; index--) {
    const type = componentTypes[index];
    minRemaining[index] = minRemaining[index + 1]
      + Math.min(...candidatesByType.get(type).map((item) => Number(item.price)));
  }

  let states = [{ chosen: {}, total: 0, score: 0 }];
  const beamWidth = 3000;
  for (let index = 0; index < componentTypes.length; index++) {
    const type = componentTypes[index];
    const nextStates = [];
    for (const state of states) {
      for (const item of candidatesByType.get(type)) {
        const total = state.total + Number(item.price);
        if (!Number.isFinite(total) || total + minRemaining[index + 1] > budget) continue;
        const chosen = { ...state.chosen, [type]: item };
        const cpu = chosen.CPU;
        const board = chosen.MAINBOARD;
        const gpu = chosen.GPU;
        if (cpu && board && cpu.socket && board.socket && cpu.socket !== board.socket) continue;
        if (board && chosen.RAM && board.ram && chosen.RAM.ram && board.ram !== chosen.RAM.ram) continue;
        if (cpu && chosen['TẢN NHIỆT'] && cpu.socket && chosen['TẢN NHIỆT'].socket && cpu.socket !== chosen['TẢN NHIỆT'].socket) continue;
        if (gpu && chosen.CASE && gpu.length && chosen.CASE.gpuLength && Number(gpu.length) > Number(chosen.CASE.gpuLength)) continue;
        if (board && chosen.CASE && board.form && chosen.CASE.form && !caseSupportsBoardForm(chosen.CASE.form, board.form)) continue;
        if (cpu && gpu && chosen.PSU) {
          const minimumW = powerAssessment([cpu, gpu]).recommendedPsuW;
          if (Number(chosen.PSU.watts || psuRatedWatts(chosen.PSU)) < minimumW) continue;
        }
        const score = state.score + weights[type] * (rankScore.get(`${type}:${item.id}`) || 0);
        if (index === componentTypes.length - 1 && compatibility(
          Object.fromEntries(Object.entries(chosen).map(([partType, product]) => [partType, product.id])),
          catalog
        ).status === 'incompatible') continue;
        nextStates.push({ chosen, total, score });
      }
    }
    if (!nextStates.length) return null;
    nextStates.sort((a, b) => {
      const scoreA = a.score + (index === componentTypes.length - 1 ? a.total / budget * 0.12 : 0);
      const scoreB = b.score + (index === componentTypes.length - 1 ? b.total / budget * 0.12 : 0);
      return scoreB - scoreA || a.total - b.total;
    });
    states = nextStates.slice(0, beamWidth);
  }

  const finalStates = states.slice(0, options.randomize ? 5 : 1);
  const random = typeof options.random === 'function' ? options.random() : Math.random();
  const selected = options.randomize
    ? finalStates[Math.min(finalStates.length - 1, Math.floor(Math.max(0, random) * finalStates.length))]
    : finalStates[0];
  const chosen = selected.chosen;
  const total = selected.total;
  return {
    name: normalizeBuildName(`PC ${purpose} theo catalog SQL`, 'PC theo catalog SQL'),
    budget,
    areaId,
    components: Object.fromEntries(Object.entries(chosen).map(([type, item]) => [type, item.id])),
    totalPrice: total,
    priceEstimate: Object.values(chosen).some((item) => item.priceSource !== 'market'),
    source: 'sql'
  };
}

function parseModelJson(text) {
  const cleaned = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  return JSON.parse(cleaned);
}

function normalizeBuildName(value, fallback = 'PC theo yêu cầu') {
  const clean = (candidate) => String(candidate ?? '').replace(/\s+/gu, ' ').trim();
  let name = clean(value);
  if (name.length < 2) name = clean(fallback);
  if (name.length < 2) name = 'PC Build';

  let bounded = '';
  for (const character of name) {
    if (bounded.length + character.length > 60) break;
    bounded += character;
  }
  bounded = bounded.trim();
  return bounded.length >= 2 ? bounded : 'PC Build';
}

function decodePathPart(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}
const componentTypes = ['CPU', 'MAINBOARD', 'GPU', 'RAM', 'SSD', 'PSU', 'CASE', 'TẢN NHIỆT'];
function hasUsableProductPrice(item) {
  const price = Number(item?.price);
  return Number.isFinite(price) && price > 0;
}
function hasMarketProductPrice(item) {
  return hasUsableProductPrice(item) && item?.priceSource === 'market';
}
async function buildView(build) {
  const catalog = await sqlModels.listProducts({ areaId: build.areaId });
  const catalogById = new Map(catalog.map((item) => [item.id, item]));
  const components = Object.fromEntries(
    componentTypes.map((type) => [type, catalogById.get(build.components[type]) || null])
  );
  const selected = Object.values(components).filter(Boolean);
  const priced = selected.filter(hasUsableProductPrice);
  const total = priced.reduce((sum, item) => sum + Number(item.price), 0);
  const power = powerAssessment(selected);
  return {
    ...build,
    version: Number(build.version || 1),
    syncState: 'synced',
    components,
    totalPrice: total,
    priceComplete: selected.every(hasUsableProductPrice),
    missingPriceCount: selected.length - priced.length,
    priceEstimate: priced.some((item) => item.priceSource !== 'market'),
    completion: Math.round(selected.length / componentTypes.length * 100),
    estimatedPower: power.estimatedLoadW,
    recommendedPsu: power.recommendedPsuW,
    powerAssessment: power,
    powerDetails: selected.map((item) => ({ id: item.id, name: item.name, watts: Number(item.power || 0), type: item.type }))
  };
}
function compatibility(components, catalog = []) {
  const catalogById = new Map(catalog.map((item) => [item.id, item]));
  const items = Object.entries(components || {}).map(([type, productId]) => {
    const item = catalogById.get(String(productId));
    return item?.type === type ? item : null;
  }).filter(Boolean);
  const selectedIds = new Set(items.map((item) => item.id));
  const issues = [];
  const cpu = items.find((item) => item?.type === 'CPU');
  const board = items.find((item) => item?.type === 'MAINBOARD');
  const ram = items.find((item) => item?.type === 'RAM');
  const psu = items.find((item) => item?.type === 'PSU');
  const gpu = items.find((item) => item?.type === 'GPU');
  const box = items.find((item) => item?.type === 'CASE');
  const cooler = items.find((item) => item?.type === 'TẢN NHIỆT');
  const power = powerAssessment(items);
  const powerBasis = power.manufacturerMinimumW && power.recommendedPsuW === power.manufacturerMinimumW
    ? `mức PSU hãng khuyến nghị ${power.manufacturerMinimumW}W`
    : `mức hệ thống đề nghị ${power.recommendedPsuW}W${power.manufacturerMinimumW ? ` (mức hãng là ${power.manufacturerMinimumW}W)` : ''}`;
  const caseFitsBoard = caseSupportsBoardForm(box?.form, board?.form);
  const validCpuBoardSocket = Boolean(cpu?.socket && board?.socket);
  const validBoardRam = Boolean(board?.ram && ram?.ram);
  const validGpuLength = Number.isFinite(Number(gpu?.length)) && Number.isFinite(Number(box?.gpuLength));
  const validCaseForm = Boolean(board?.form && box?.form);
  if (validCpuBoardSocket && cpu.socket !== board.socket) issues.push({ code: 'SOCKET', severity: 'error', message: `Socket không khớp: ${cpu.name} dùng ${cpu.socket}, còn ${board.name} là ${board.socket}.` });
  if (validBoardRam && board.ram !== ram.ram) issues.push({ code: 'RAM', severity: 'error', message: `Chuẩn RAM không khớp: mainboard hỗ trợ ${board.ram}, còn RAM đang chọn là ${ram.ram}.` });
  if (psu && power.selectedPsuW == null) {
    issues.push({ code: 'PSU', severity: 'warning', message: `Catalog chưa có công suất xác nhận cho ${psu.name}; cần kiểm tra nhãn PSU trước khi kết luận có đủ ${power.recommendedPsuW}W.` });
  } else if (psu && power.selectedPsuW < power.recommendedPsuW) {
    const shortfall = power.recommendedPsuW - Number(power.selectedPsuW || 0);
    const gpuName = power.manufacturerGpuNames.join(', ');
    issues.push({ code: 'PSU', severity: 'warning', message: `Nguồn ${psu.name} (${power.selectedPsuW || 'chưa xác định'}W) thiếu ${shortfall}W so với ${powerBasis}${gpuName && power.recommendedPsuW === power.manufacturerMinimumW ? ` cho ${gpuName}` : ''}.` });
  }
  if (validGpuLength && Number(gpu.length) > Number(box.gpuLength)) issues.push({ code: 'CASE_SIZE', severity: 'error', message: `GPU dài ${gpu.length}mm, vượt khoảng trống ${box.gpuLength}mm của case.` });
  if (cpu?.socket && cooler?.socket && cpu.socket !== cooler.socket) issues.push({ code: 'COOLER_SOCKET', severity: 'error', message: `Tản nhiệt hỗ trợ ${cooler.socket}, không khớp socket ${cpu.socket} của CPU.` });
  if (validCaseForm && !caseFitsBoard) issues.push({ code: 'CASE_FORM', severity: 'error', message: `Mainboard ${board.form} không vừa case ${box.form}.` });
  const recommendations = [];
  const recommendationIds = new Set();
  const addRecommendations = (type, predicate, reason) => {
    catalog
      .filter((item) => item.type === type && hasUsableProductPrice(item) && !selectedIds.has(item.id) && !recommendationIds.has(item.id) && predicate(item))
      .sort((a, b) => Number(a.price || 0) - Number(b.price || 0))
      .slice(0, 3)
      .forEach((item) => {
        recommendationIds.add(item.id);
        recommendations.push({ ...item, recommendationReason: reason });
      });
  };
  if (gpu && (!psu || power.selectedPsuW == null || power.selectedPsuW < power.recommendedPsuW)) {
    addRecommendations('PSU', (item) => psuRatedWatts(item) >= power.recommendedPsuW,
      `Công suất từ ${power.recommendedPsuW}W để đạt mức đề nghị cho cấu hình.`);
  }
  if (cpu && board && cpu.socket !== board.socket) {
    addRecommendations('MAINBOARD', (item) => item.socket === cpu.socket,
      `Socket ${cpu.socket} tương thích với CPU đang chọn.`);
  }
  if (board && ram && board.ram && ram.ram && board.ram !== ram.ram) {
    addRecommendations('RAM', (item) => item.ram === board.ram,
      `Chuẩn ${board.ram} được mainboard hỗ trợ.`);
  }
  if (cpu && cooler && cpu.socket && cooler.socket && cpu.socket !== cooler.socket) {
    addRecommendations('TẢN NHIỆT', (item) => !item.socket || item.socket === cpu.socket,
      `Hỗ trợ socket ${cpu.socket} của CPU.`);
  }
  if (board && box && validCaseForm && !caseFitsBoard) {
    addRecommendations('CASE', (item) => caseSupportsBoardForm(item.form, board.form),
      `Hỗ trợ mainboard form factor ${board.form}.`);
  }
  if (gpu && box && validGpuLength && Number(gpu.length) > Number(box.gpuLength)) {
    addRecommendations('CASE', (item) => Number(item.gpuLength || 0) >= Number(gpu.length),
      `Khoảng trống GPU ít nhất ${gpu.length}mm.`);
  }
  const psuDetail = psu
    ? power.selectedPsuW == null
      ? `Chưa xác minh được công suất của ${psu.name} trong SQL; cần kiểm tra nhãn nguồn.`
      : power.selectedPsuW >= power.recommendedPsuW
      ? `Nguồn đang chọn ${psu.name}, đạt ${powerBasis} (dư ${power.marginW}W so với mức đề nghị hệ thống).`
      : `Nguồn đang chọn ${psu.name}, thiếu ${Math.abs(power.marginW)}W so với ${powerBasis}.`
    : `Chưa chọn PSU. Nên dùng nguồn tối thiểu ${power.recommendedPsuW}W.`;
  const criteria = [
    {
      code: 'SOCKET',
      severity: 'error',
      status: validCpuBoardSocket ? (cpu.socket === board.socket ? 'pass' : 'error') : 'unchecked',
      comparedFields: ['CPU.socket', 'MAINBOARD.socket'],
      assumptions: [],
      detail: validCpuBoardSocket ? `CPU ${cpu.socket}; mainboard ${board.socket}.` : 'Chọn CPU và mainboard có socket trong catalog để kiểm tra.',
      remediation: 'Chọn mainboard cùng socket với CPU.'
    },
    {
      code: 'RAM',
      severity: 'error',
      status: validBoardRam ? (board.ram === ram.ram ? 'pass' : 'error') : 'unchecked',
      comparedFields: ['MAINBOARD.ram', 'RAM.ram'],
      assumptions: [],
      detail: validBoardRam ? `Mainboard ${board.ram}; RAM ${ram.ram}.` : !ram || !board ? 'Chọn cả mainboard và RAM để kiểm tra chuẩn bộ nhớ.' : `Đã chọn mainboard và RAM, nhưng SQL chưa có chuẩn bộ nhớ cho ${!board.ram ? board.name : ram.name}.`,
      remediation: 'Chọn RAM đúng chuẩn mà mainboard hỗ trợ.'
    },
    {
      code: 'PSU',
      severity: 'warning',
      status: psu ? (power.selectedPsuW != null && power.selectedPsuW >= power.recommendedPsuW ? 'pass' : 'warning') : 'unchecked',
      comparedFields: ['PSU.watts', 'GPU.recommendedPsuW', 'estimatedLoadW'],
      assumptions: ['Tải CPU/GPU lấy từ catalog; mức PSU của GPU lấy theo nhà sản xuất khi SQL có dữ liệu.'],
      detail: `${psuDetail} Tải CPU/GPU ước tính ${power.estimatedLoadW}W; cách tính: ${power.method}.`,
      source: power.sourceEntry,
      remediation: `Chọn PSU từ ${power.recommendedPsuW}W trở lên; đối chiếu nhãn công suất và dây cấp nguồn của GPU.`
    },
    {
      code: 'CASE_SIZE',
      severity: 'error',
      status: validGpuLength ? (Number(gpu.length) <= Number(box.gpuLength) ? 'pass' : 'error') : 'unchecked',
      comparedFields: ['GPU.length', 'CASE.gpuLength'],
      assumptions: [],
      detail: validGpuLength ? `GPU ${gpu.length}mm; case hỗ trợ tối đa ${box.gpuLength}mm.` : 'Chưa đủ dữ liệu chiều dài GPU hoặc khoảng trống case trong SQL.',
      remediation: 'Chọn case có khoảng trống GPU phù hợp.'
    },
    {
      code: 'COOLER_SOCKET',
      severity: 'error',
      status: cpu && cooler && cooler.socket ? (cpu.socket === cooler.socket ? 'pass' : 'error') : 'unchecked',
      comparedFields: ['CPU.socket', 'TẢN NHIỆT.socket'],
      assumptions: cooler && !cooler.socket ? ['SQL chưa có socket hỗ trợ của tản nhiệt.'] : [],
      detail: cpu && cooler?.socket ? `CPU ${cpu.socket}; tản nhiệt hỗ trợ ${cooler.socket}.` : !cpu || !cooler ? 'Chọn cả CPU và tản nhiệt để kiểm tra socket.' : `Đã chọn tản nhiệt ${cooler.name}, nhưng SQL chưa có socket hỗ trợ để đối chiếu.`,
      remediation: 'Chọn tản nhiệt hỗ trợ socket của CPU.'
    },
    {
      code: 'CASE_FORM',
      severity: 'error',
      status: validCaseForm ? (caseFitsBoard ? 'pass' : 'error') : 'unchecked',
      comparedFields: ['MAINBOARD.form', 'CASE.form'],
      assumptions: [],
      detail: validCaseForm ? `Mainboard ${board.form}; case ${box.form}.` : 'Chưa đủ dữ liệu form factor của mainboard hoặc case.',
      remediation: 'Chọn case hỗ trợ kích thước mainboard.'
    }
  ];
  const checkedCriteria = criteria.filter((item) => item.status !== 'unchecked');
  const hasUnchecked = criteria.some((item) => item.status === 'unchecked');
  const status = issues.some((item) => item.severity === 'error')
    ? 'incompatible'
    : issues.length
      ? 'warning'
      : hasUnchecked || !checkedCriteria.length ? 'partial' : 'compatible';
  return {
    status,
    selectedCount: selectedIds.size,
    score: checkedCriteria.length
      ? Math.max(0, Math.round(((checkedCriteria.length - issues.length) / checkedCriteria.length) * 100))
      : null,
    issues,
    estimatedPower: power.estimatedLoadW,
    recommendedPsu: power.recommendedPsuW,
    powerAssessment: power,
    recommendations,
    criteria,
    checkedAt: new Date().toISOString(),
    rulesVersion: 'catalog-v1'
  };
}

module.exports = { money, catalogPromptSelection, pcKnowledgePrompt, psuRatedWatts, normalizeFormFactor, caseSupportsBoardForm, powerAssessment, formatBuildPowerSummary, isPowerQuestion, selectSqlBuild, formatCatalogQuestionAnswer, parseModelJson, normalizeBuildName, decodePathPart, componentTypes, hasUsableProductPrice, hasMarketProductPrice, buildView, compatibility };
