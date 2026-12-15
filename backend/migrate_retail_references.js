// Add sourceable retail quote metadata without changing the 13-table schema.
require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });

const sql = require('mssql');

const TARGET = 'PCBuildLocal';
const CHECKED_ON = '2026-12-15';
const COLUMNS = [
  'gia_tham_khao_ban_le',
  'url_tham_khao_ban_le',
  'ngay_kiem_tra_tham_khao_ban_le',
  'tinh_trang_tham_khao_ban_le',
  'do_khop_tham_khao_ban_le',
];

// One-store quotes are stored as provenance, not regional market rows. A catalog
// estimate may be aligned with a verified SKU quote while retaining its
// catalog_estimate label; availability and SKU match remain explicit.
const REFERENCES = [
  { id: 'cpu-7600', price: 4830000, url: 'https://lephung.vn/san-pham/amd-ryzen-5-7600', availability: 'contact', match: 'variant_uncertain' },
  { id: 'cpu-7800x3d', price: 11990000, url: 'https://gearvn.com/products/amd-ryzen-7-7800x3d', availability: 'unknown', match: 'variant_uncertain' },
  { id: 'gpu-4060', price: 8690000, url: 'https://cuongtech.vn/san-pham/vga-asus-dual-rtx-4060-oc-8gb', availability: 'available', match: 'variant_uncertain' },
  { id: 'gpu-4060-msi', price: 8450000, url: 'https://pcstore.vn/linh-kien/card-man-hinh-msi-rtx-4060-ventus-2x-black-8gb-oc-7631.html', availability: 'unknown', match: 'exact' },
  { id: 'gpu-4060-gigabyte', price: 7999000, catalogPrice: 7999000, url: 'https://qvc.vn/vga-gigabyte-rtx-4060-windforce-oc-8gb-n4060wf2oc-8gd.html', availability: 'out_of_stock', match: 'exact' },
  { id: 'gpu-3060-zotac', price: 7850000, url: 'https://365pc.vn/card-man-hinh-zotac-rtx-3060-12g-gddr6-gaming-twin-edge-new-601-15.html', availability: 'available', match: 'exact' },
  { id: 'mb-b650-aorus', price: 6899000, url: 'https://npcshop.vn/mainboard-gigabyte-b650-aorus-elite-ax-ddr5', availability: 'available', match: 'exact' },
  { id: 'mb-b650m', price: 3590000, url: 'https://lephung.vn/san-pham/mainboard-msi-b650m-gaming-plus-wifi', availability: 'available', match: 'exact' },
  { id: 'case-air-100', price: 1250000, url: 'https://kccshop.vn/vo-case-montech-air-100-argb-black-c631cnc10003/', availability: 'available', match: 'exact' },
  { id: 'case-h5-flow', price: 1730000, url: 'https://lephung.vn/san-pham/nzxt-h5-flow-all-black', availability: 'contact', match: 'exact' },
  { id: 'cooler-ak400', price: 590000, url: 'https://kccshop.vn/tan-nhiet-cpu-chinh-hang-deepcool-ak400/', availability: 'available', match: 'variant_uncertain' },
  { id: 'psu-750', price: 2590000, url: 'https://baoanpc.com/psu-nguon-may-tinh/nguon-may-tinh-cooler-master-mwe-gold-750-v2-750w-80-plus-gold-mau-den-full-modular-pv405.html', availability: 'available', match: 'exact' },
  { id: 'psu-650', price: null, url: 'https://cellphones.com.vn/nguon-may-tinh-corsair-rm650e.html', availability: 'out_of_stock', match: 'variant_uncertain' },
  { id: 'ram-16-ddr5', price: 5790000, url: 'https://lephung.vn/san-pham/ram-5-corsair-16gb-5200-cmk-c40', availability: 'contact', match: 'exact' },
  { id: 'ram-32-ddr5', price: 13959000, catalogPrice: 13959000, url: 'https://trivietpc.vn/ram-desktop-kingston-fury-beast-32gb-ddr5-kf556c40bbk2-32/', availability: 'available', match: 'exact' },
  { id: 'ssd-nv2', price: 1600000, url: 'https://techspace.vn/o-cung-ssd-kingston-nv2-1tb-pcie-4-0-x4', availability: 'available', match: 'exact' },
  { id: 'ssd-sn770', price: 2190000, url: 'https://gearvn.com/products/ssd-wd-black-sn770-1tb-m-2-nvme-pcie-gen4', availability: 'unknown', match: 'exact' },
];

function getOptions() {
  if (!process.argv.includes(`--target=${TARGET}`) || process.env.MSSQL_DATABASE !== TARGET) {
    throw new Error(`Từ chối chạy. Cần --target=${TARGET} và cấu hình backend/.env trỏ đúng database.`);
  }
  const modes = ['--dry-run', '--apply'].filter((flag) => process.argv.includes(flag));
  if (modes.length !== 1) throw new Error('Chọn đúng một chế độ: --dry-run hoặc --apply.');
  const backupArgument = process.argv.find((arg) => arg.startsWith('--verified-backup-path='));
  const verifiedBackupPath = backupArgument?.slice('--verified-backup-path='.length);
  if (modes[0] === '--apply' && !verifiedBackupPath) {
    throw new Error('Chế độ apply cần --verified-backup-path=<bản sao đã chạy RESTORE VERIFYONLY WITH CHECKSUM bằng tài khoản quản trị SQL>.');
  }
  return { mode: modes[0], verifiedBackupPath };
}

async function connect() {
  return sql.connect({
    server: process.env.MSSQL_SERVER,
    port: Number(process.env.MSSQL_PORT),
    user: process.env.MSSQL_USER,
    password: process.env.MSSQL_PASSWORD,
    database: process.env.MSSQL_DATABASE,
    options: {
      encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
      trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true',
    },
    connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 10000),
    requestTimeout: Number(process.env.MSSQL_REQUEST_TIMEOUT || 30000),
  });
}

async function verifyBackupRecord(pool, backupPath) {
  const directoryResult = await pool.request().query(
    "SELECT CAST(SERVERPROPERTY(N'InstanceDefaultBackupPath') AS NVARCHAR(4000)) AS directory",
  );
  const directory = String(directoryResult.recordset[0]?.directory || '').replace(/[\\/]+$/, '');
  const normalizedPath = String(backupPath || '').replace(/\\/g, '/');
  const normalizedDirectory = directory.replace(/\\/g, '/');
  if (!normalizedDirectory || !normalizedPath.startsWith(`${normalizedDirectory}/PCBuildLocal_`)) {
    throw new Error('Bản sao đã xác minh phải nằm trong thư mục backup SQL và có tên PCBuildLocal_.');
  }
  const result = await pool.request().input('backupPath', sql.NVarChar(4000), backupPath).query(`
    SELECT TOP (1) s.backup_finish_date, s.has_backup_checksums, s.is_copy_only
    FROM msdb.dbo.backupset s
    JOIN msdb.dbo.backupmediafamily m ON m.media_set_id=s.media_set_id
    WHERE s.database_name=N'PCBuildLocal' AND m.physical_device_name=@backupPath
    ORDER BY s.backup_finish_date DESC;
  `);
  const record = result.recordset[0];
  if (!record || !record.backup_finish_date || !record.has_backup_checksums || !record.is_copy_only) {
    throw new Error('Không tìm thấy metadata bản sao COPY_ONLY có checksum trong msdb; dừng migration.');
  }
  return record;
}

async function verifyInventory(pool) {
  const result = await pool.request().query(`
    SELECT DB_NAME() AS databaseName,
      (SELECT COUNT(*) FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND is_ms_shipped=0 AND name<>N'sysdiagrams') AS physicalTables,
      (SELECT COUNT(*) FROM sys.views WHERE schema_id=SCHEMA_ID(N'dbo')) AS views,
      (SELECT COUNT(*) FROM dbo.linh_kien) AS products,
      (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.linh_kien') AND name IN (${COLUMNS.map((name) => `N'${name}'`).join(',')})) AS metadataColumns;
  `);
  const counts = result.recordset[0];
  if (counts.databaseName !== TARGET || Number(counts.physicalTables) !== 13 || Number(counts.views) !== 30 || Number(counts.products) !== REFERENCES.length) {
    throw new Error('Schema hoặc số linh kiện không khớp kiểm kê PCBuild; không thay đổi dữ liệu.');
  }
  return counts;
}

async function apply(pool) {
  const transaction = new sql.Transaction(pool);
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const state = await transaction.request().query(`
      SELECT
        (SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.linh_kien') AND name IN (${COLUMNS.map((name) => `N'${name}'`).join(',')})) AS metadataColumns,
        (SELECT COUNT(*) FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID(N'dbo.linh_kien') AND name IN (
          N'CK_linh_kien_retail_reference_price', N'CK_linh_kien_retail_reference_availability',
          N'CK_linh_kien_retail_reference_match', N'CK_linh_kien_retail_reference_metadata'
        )) AS metadataChecks,
        OBJECT_ID(N'dbo.products', N'V') AS productsView;
    `);
    const schema = state.recordset[0];
    const columns = Number(schema.metadataColumns);
    const checks = Number(schema.metadataChecks);
    if (columns !== 0 && columns !== COLUMNS.length) throw new Error('Đang có một phần cột tham chiếu bán lẻ; cần rà soát thủ công.');
    if (checks !== 0 && checks !== 4) throw new Error('Đang có một phần ràng buộc tham chiếu bán lẻ; cần rà soát thủ công.');
    if (!schema.productsView) throw new Error('Thiếu view dbo.products.');

    if (columns === 0) {
      await transaction.request().query(`
        ALTER TABLE dbo.linh_kien ADD
          gia_tham_khao_ban_le BIGINT NULL,
          url_tham_khao_ban_le NVARCHAR(1000) NULL,
          ngay_kiem_tra_tham_khao_ban_le DATE NULL,
          tinh_trang_tham_khao_ban_le NVARCHAR(16) NULL,
          do_khop_tham_khao_ban_le NVARCHAR(24) NULL;
      `);
    }
    if (checks === 0) {
      await transaction.request().query(`
        ALTER TABLE dbo.linh_kien WITH CHECK ADD
          CONSTRAINT CK_linh_kien_retail_reference_price CHECK (gia_tham_khao_ban_le IS NULL OR gia_tham_khao_ban_le > 0),
          CONSTRAINT CK_linh_kien_retail_reference_availability CHECK (tinh_trang_tham_khao_ban_le IS NULL OR tinh_trang_tham_khao_ban_le IN (N'available', N'contact', N'out_of_stock', N'unknown')),
          CONSTRAINT CK_linh_kien_retail_reference_match CHECK (do_khop_tham_khao_ban_le IS NULL OR do_khop_tham_khao_ban_le IN (N'exact', N'variant_uncertain', N'unverified')),
          CONSTRAINT CK_linh_kien_retail_reference_metadata CHECK (
            (url_tham_khao_ban_le IS NULL AND ngay_kiem_tra_tham_khao_ban_le IS NULL AND tinh_trang_tham_khao_ban_le IS NULL AND do_khop_tham_khao_ban_le IS NULL AND gia_tham_khao_ban_le IS NULL)
            OR (url_tham_khao_ban_le IS NOT NULL AND ngay_kiem_tra_tham_khao_ban_le IS NOT NULL AND tinh_trang_tham_khao_ban_le IS NOT NULL AND do_khop_tham_khao_ban_le IS NOT NULL)
          );
      `);
    }
    await transaction.request().query(`
      ALTER VIEW dbo.products AS
        SELECT ma_linh_kien AS id, nhom AS type, ten_linh_kien AS name, gia AS price,
          dien_tieu_thu_w AS power, de_cam_cpu AS socket, loai_ram AS ram, khuon_dang AS form,
          chieu_dai_mm AS length, chieu_dai_gpu_toi_da_mm AS gpuLength, cong_suat_w AS watts,
          nguon_de_xuat_toi_thieu_w AS recommendedPsuW, tai_lieu_nguon AS recommendedPsuSource,
          gia_tham_khao_ban_le AS retailReferencePrice, url_tham_khao_ban_le AS retailReferenceUrl,
          ngay_kiem_tra_tham_khao_ban_le AS retailReferenceCheckedOn,
          tinh_trang_tham_khao_ban_le AS retailReferenceAvailability,
          do_khop_tham_khao_ban_le AS retailReferenceMatch
        FROM dbo.linh_kien;
    `);

    for (const item of REFERENCES) {
      const result = await transaction.request()
        .input('id', sql.NVarChar(32), item.id)
        .input('price', sql.BigInt, item.price)
        .input('catalogPrice', sql.BigInt, item.catalogPrice ?? null)
        .input('url', sql.NVarChar(1000), item.url)
        .input('availability', sql.NVarChar(16), item.availability)
        .input('match', sql.NVarChar(24), item.match)
        .input('checkedOn', sql.NVarChar(10), CHECKED_ON)
        .query(`UPDATE dbo.linh_kien SET gia=COALESCE(@catalogPrice,gia), gia_tham_khao_ban_le=@price, url_tham_khao_ban_le=@url,
                  ngay_kiem_tra_tham_khao_ban_le=CONVERT(date,@checkedOn,23),
                  tinh_trang_tham_khao_ban_le=@availability, do_khop_tham_khao_ban_le=@match
                WHERE ma_linh_kien=@id; SELECT @@ROWCOUNT AS rowsAffected;`);
      if (Number(result.recordset[0]?.rowsAffected) !== 1) throw new Error(`Không tìm thấy đúng một sản phẩm ${item.id}.`);
    }
    const verified = await transaction.request().query(`
      SELECT COUNT(*) AS productCount,
        SUM(CASE WHEN retailReferenceUrl IS NOT NULL THEN 1 ELSE 0 END) AS referencedProducts,
        SUM(CASE WHEN retailReferencePrice IS NOT NULL THEN 1 ELSE 0 END) AS quotedProducts,
        (SELECT COUNT(*) FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND is_ms_shipped=0 AND name<>N'sysdiagrams') AS physicalTables,
        (SELECT COUNT(*) FROM sys.views WHERE schema_id=SCHEMA_ID(N'dbo')) AS views
      FROM dbo.products;
    `);
    const counts = verified.recordset[0];
    if (Number(counts.productCount) !== REFERENCES.length || Number(counts.referencedProducts) !== REFERENCES.length || Number(counts.physicalTables) !== 13 || Number(counts.views) !== 30) {
      throw new Error('Kiểm tra trong transaction không khớp; rollback migration.');
    }
    const priceAlignment = await transaction.request().query(`
      SELECT COUNT(*) AS mismatches FROM dbo.products
      WHERE retailReferencePrice IS NOT NULL AND price <> retailReferencePrice;
    `);
    if (Number(priceAlignment.recordset[0]?.mismatches) !== 0) {
      throw new Error('Giá estimate chưa khớp báo giá có nguồn; rollback migration.');
    }
    await transaction.commit();
  } catch (error) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      error.rollbackError = rollbackError.message;
    }
    throw error;
  }
}

async function main() {
  const { mode, verifiedBackupPath } = getOptions();
  const pool = await connect();
  try {
    const inventory = await verifyInventory(pool);
    console.log(JSON.stringify({ mode: mode.slice(2), target: TARGET, physicalTables: Number(inventory.physicalTables), views: Number(inventory.views), products: Number(inventory.products), retailReferences: REFERENCES.length }));
    if (mode === '--dry-run') return;
    const backup = await verifyBackupRecord(pool, verifiedBackupPath);
    await apply(pool);
    const result = await pool.request().query(`
      SELECT COUNT(*) AS productCount,
        SUM(CASE WHEN retailReferenceUrl IS NOT NULL THEN 1 ELSE 0 END) AS referencedProducts,
        SUM(CASE WHEN retailReferencePrice IS NOT NULL THEN 1 ELSE 0 END) AS quotedProducts,
        (SELECT COUNT(*) FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND is_ms_shipped=0 AND name<>N'sysdiagrams') AS physicalTables,
        (SELECT COUNT(*) FROM sys.views WHERE schema_id=SCHEMA_ID(N'dbo')) AS views
      FROM dbo.products;
    `);
    const verified = result.recordset[0];
    if (Number(verified.productCount) !== REFERENCES.length || Number(verified.referencedProducts) !== REFERENCES.length || Number(verified.physicalTables) !== 13 || Number(verified.views) !== 30) {
      throw new Error('Kiểm tra sau migration không khớp; hãy xem backup đã xác minh.');
    }
    console.log(JSON.stringify({ applied: true, backupPath: verifiedBackupPath, backupFinishedAt: backup.backup_finish_date, ...verified }));
  } finally {
    await pool.close();
  }
}

module.exports = { REFERENCES, CHECKED_ON, TARGET };

if (require.main === module) {
  main().catch((error) => {
    console.error(JSON.stringify({ code: error.code, number: error.number, message: error.message, rollbackError: error.rollbackError }));
    process.exitCode = 1;
  });
}
