'use strict';

const DATASET = 'docyx/pc-part-dataset';
const SOURCE_COMMIT = 'c52a04ca9465c83997ed335f7767b09a2005dd26';

const facts = new Map();

function register(vendor, from, to, names) {
  for (const model of names.split('|').map((value) => value.trim()).filter(Boolean)) {
    const name = `${vendor} ${model}`;
    facts.set(name.toLocaleLowerCase('en-US'), { name, from, to });
  }
}

register('ASRock', 64, 128, 'B450 Steel Legend|B450M Steel Legend');
register('ASRock', 192, 256, 'Z790 LiveMixer|Z790 Nova WiFi|Z790 PG LIGHTNING|Z790 PG SONIC|Z790 Pro RS|Z790 PRO RS WIFI|Z790 Riptide WiFi|Z790 Steel Legend WiFi|Z790 Taichi|Z790 Taichi Carrara|Z790 Taichi Lite|Z790-C');
register('ASRock', 96, 128, 'Z790 PG-ITX/TB4|Z790I Lightning WiFi|Z790M-ITX WIFI');

register('Asus', 192, 256, 'PRIME Z890-P|PRIME Z890-P WIFI|PRIME Z890-P WIFI-CSM|PRIME Z890-P-CSM|PRIME Z890M-PLUS WIFI|PRIME Z890M-PLUS WIFI-CSM|ROG CROSSHAIR X870E HERO|ROG MAXIMUS Z890 EXTREME|ROG MAXIMUS Z890 HERO|ROG STRIX X870-A GAMING WIFI|ROG STRIX X870E-E GAMING WIFI|ROG STRIX Z890-E GAMING WIFI|ROG STRIX Z890-F GAMING WIFI|TUF GAMING B850-PLUS WIFI|TUF GAMING B850M-PLUS WIFI|TUF GAMING Z890-PLUS WIFI|TUF GAMING Z890-PRO WIFI|Z890 AYW GAMING WIFI W');
register('Asus', 96, 128, 'ROG MAXIMUS Z890 APEX|ROG STRIX B850-I GAMING WIFI|ROG STRIX Z890-I GAMING WIFI');

register('Gigabyte', 192, 256, 'Z790 AERO G|Z790 AORUS ELITE|Z790 AORUS ELITE AX|Z790 AORUS ELITE AX ICE|Z790 AORUS ELITE AX-W|Z790 AORUS ELITE X|Z790 AORUS ELITE X AX|Z790 AORUS ELITE X WIFI7|Z790 AORUS MASTER|Z790 AORUS MASTER X|Z790 AORUS PRO X|Z790 AORUS PRO X WIFI7|Z790 AORUS XTREME|Z790 AORUS XTREME X|Z790 AORUS XTREME X ICE|Z790 D|Z790 D AC|Z790 D AX|Z790 D WIFI (rev. 1.0)|Z790 EAGLE|Z790 EAGLE AX|Z790 GAMING PLUS AX|Z790 GAMING X|Z790 GAMING X AX|Z790 UD|Z790 UD AC|Z790 UD AX|Z790M AORUS ELITE|Z790M AORUS ELITE AX|Z790M AORUS ELITE AX ICE');
register('Gigabyte', 96, 128, 'Z790 AORUS TACHYON|Z790I AORUS ULTRA');
register('Gigabyte', 256, 128, 'Z890 AORUS TACHYON ICE');

register('MSI', 64, 128, 'B450 TOMAHAWK');
register('MSI', 192, 256, 'MAG Z790 TOMAHAWK MAX WIFI|MAG Z790 TOMAHAWK WIFI|MEG Z790 ACE|MEG Z790 ACE MAX|MEG Z790 GODLIKE|MEG Z790 GODLIKE MAX|MPG Z790 CARBON MAX WIFI|MPG Z790 CARBON WIFI II|MPG Z790 EDGE TI MAX WIFI|MPG Z790 EDGE WIFI|PRO Z790-A MAX WIFI|PRO Z790-A WIFI|PRO Z790-P|PRO Z790-P II|PRO Z790-P WIFI|PRO Z790-S WIFI|PRO Z790-VC WIFI|Z790 GAMING PRO WIFI|Z790 GAMING WIFI|Z790-S01');
register('MSI', 96, 128, 'MPG Z790I EDGE WIFI');
register('MSI', 128, 256, 'PRO B850M-A WIFI');

register('Biostar', 96, 128, 'B650MT');
register('Biostar', 192, 256, 'Z790 VALKYRIE|Z790A-SILVER');

// Hiệu chỉnh này được kiểm tra riêng, không thuộc 100 ứng viên ghép tên chính xác.
register('Gigabyte', 192, 256, 'B650 AORUS ELITE AX');

function asrockUrl(name) {
  const model = name.replace(/^ASRock\s+/i, '');
  if (/^B450M Steel Legend$/i.test(model)) return 'https://www.asrock.com/mb/amd/b450m%20steel%20legend/';
  if (/^B450 Steel Legend$/i.test(model)) return 'https://www.asrock.com/MB/AMD/B450%20Steel%20Legend/index.asp';
  const query = encodeURIComponent(model).replace(/%20/g, '+');
  return `https://www.asrock.com/mb/overview.asp?Model=${query}`;
}

function asusUrl(name) {
  const model = name.replace(/^Asus\s+/i, '');
  const slug = model.toLowerCase().replace(/\s+/g, '-');
  if (model.startsWith('ROG ')) {
    const family = model.startsWith('ROG CROSSHAIR') ? 'rog-crosshair'
      : model.startsWith('ROG MAXIMUS') ? 'rog-maximus' : 'rog-strix';
    return `https://rog.asus.com/motherboards/${family}/${slug}/spec/`;
  }
  if (model.startsWith('TUF GAMING')) {
    return `https://www.asus.com/motherboards-components/motherboards/tuf-gaming/${slug}/techspec/`;
  }
  if (model.startsWith('PRIME')) {
    return `https://www.asus.com/motherboards-components/motherboards/prime/${slug}/techspec/`;
  }
  return `https://www.asus.com/motherboards-components/motherboards/others/${slug}/techspec/`;
}

function gigabyteUrl(name) {
  const model = name.replace(/^Gigabyte\s+/i, '').replace(/\s+\(rev\.\s*1\.0\)$/i, '');
  const slug = model.replace(/\s+/g, '-');
  if (/^Z790(?:M)? AORUS (?:ELITE AX|XTREME X) ICE$/i.test(model)) {
    return `https://www.gigabyte.com/Motherboard/${slug}/sp`;
  }
  if (/^B650 AORUS ELITE AX$/i.test(model)) {
    return 'https://www.gigabyte.com/se/Motherboard/B650-AORUS-ELITE-AX-rev-10-11/sp';
  }
  if (/^Z890 AORUS TACHYON ICE$/i.test(model)) {
    return `https://www.gigabyte.com/Motherboard/${slug}/sp`;
  }
  const revision = /^Z790I AORUS ULTRA$/i.test(model) || /\(rev\.\s*1\.0\)$/i.test(name) ? 'rev-10' : 'rev-1x';
  return `https://www.gigabyte.com/Motherboard/${slug}-${revision}/sp`;
}

function msiUrl(name) {
  const model = name.replace(/^MSI\s+/i, '').replace(/\s+/g, '-');
  return `https://www.msi.com/Motherboard/${model}/Specification`;
}

function biostarUrl(name) {
  const model = name.replace(/^Biostar\s+/i, '').toUpperCase();
  const productIds = { B650MT: 1135, 'Z790 VALKYRIE': 1089, 'Z790A-SILVER': 1088 };
  return `https://www.biostar-usa.com/app/en-us/mb/introduction.php?S_ID=${productIds[model]}&data-type=SPECIFICATIONS`;
}

function manufacturerUrl(name) {
  if (/^ASRock\s/i.test(name)) return asrockUrl(name);
  if (/^Asus\s/i.test(name)) return asusUrl(name);
  if (/^Gigabyte\s/i.test(name)) return gigabyteUrl(name);
  if (/^MSI\s/i.test(name)) return msiUrl(name);
  if (/^Biostar\s/i.test(name)) return biostarUrl(name);
  return null;
}

function manufacturerUrls(name) {
  if (/^Gigabyte B650 AORUS ELITE AX$/i.test(name)) {
    return [
      'https://www.gigabyte.com/se/Motherboard/B650-AORUS-ELITE-AX-rev-10-11/sp',
      'https://www.gigabyte.com/Motherboard/B650-AORUS-ELITE-AX-rev-12/sp',
    ];
  }
  return [manufacturerUrl(name)].filter(Boolean);
}

function verifiedMemoryCorrection(item, specs) {
  if (item?.category !== 'motherboard'
    || item.sourceDataset !== DATASET
    || item.sourceCommit !== SOURCE_COMMIT) return null;

  const fact = facts.get(String(item.name || '').toLocaleLowerCase('en-US'));
  if (!fact || Number(specs?.max_memory) !== fact.from) return null;

  let note = `Ảnh chụp nguồn năm 2025 ghi ${fact.from} GB; trang hãng được đối chiếu ngày 15/12/2026 ghi tối đa ${fact.to} GB. Dùng ${fact.to} GB như giới hạn công bố, đồng thời kiểm tra đúng revision bo mạch, BIOS, CPU và danh sách RAM hỗ trợ trước khi đảm bảo bộ RAM cụ thể.`;
  if (/^MSI B450 TOMAHAWK$/i.test(item.name)) {
    note += ' Hãng yêu cầu BIOS dựa trên ComboPI 1.0.0.3 trở lên để hỗ trợ dung lượng này.';
  }
  if (/^Biostar B650MT$/i.test(item.name)) {
    note += ' Hướng dẫn BIOSTAR cũ ghi 96 GB, còn trang thông số hiện hành ghi 128 GB; cần xác minh BIOS/QVL cho đúng bo mạch.';
  }
  if (/^Gigabyte B650 AORUS ELITE AX$/i.test(item.name)) {
    note += ' Trang hãng xác nhận 256 GB cho rev. 1.0/1.1 và rev. 1.2; Snapshot không lưu revision nên phải kiểm tra số revision trên PCB.';
  }
  if (/^Gigabyte Z890 AORUS TACHYON ICE$/i.test(item.name)) {
    note += ' Trang hãng ghi 2 khe DDR5, tối đa 64 GB mỗi khe.';
  }
  return `${note} Nguồn hãng: ${manufacturerUrls(item.name).join('; ')}.`;
}

const VERIFIED_MEMORY_FACTS = Object.freeze([...facts.values()].map((fact) => Object.freeze({
  ...fact,
  urls: Object.freeze(manufacturerUrls(fact.name)),
})));

module.exports = {
  DATASET,
  SOURCE_COMMIT,
  VERIFIED_MEMORY_FACTS,
  VERIFIED_MEMORY_FACT_COUNT: VERIFIED_MEMORY_FACTS.length,
  verifiedMemoryCorrection,
};
