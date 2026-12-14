require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const sql = require('mssql');

const TARGET_DATABASE = 'PCBuildLocal';
const SOURCE_TABLES = [
  'users', 'areas', 'products', 'builds', 'alerts', 'conversations', 'messages', 'scans',
  'scan_candidates', 'notifications', 'support_requests', 'password_reset_tokens',
  'market', 'market_history', 'ai_pc_examples', 'ai_external_parts_reference', 'ai_training_examples'
];
const RENAMED_SOURCES = SOURCE_TABLES.map((name) => [name, `legacy_${name}`]);

function splitBatches(source) {
  return source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
}

function assertTarget() {
  const database = String(process.env.MSSQL_DATABASE || '');
  if (database !== TARGET_DATABASE || !process.argv.includes(`--target=${TARGET_DATABASE}`)) {
    throw new Error(`Từ chối chạy. Hãy xác nhận database ${TARGET_DATABASE} bằng tham số --target=${TARGET_DATABASE}.`);
  }
}

async function migrate() {
  assertTarget();
  const pool = await new sql.ConnectionPool({
    server: process.env.MSSQL_SERVER,
    port: Number(process.env.MSSQL_PORT),
    user: process.env.MSSQL_USER,
    password: process.env.MSSQL_PASSWORD,
    database: process.env.MSSQL_DATABASE,
    options: {
      encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
      trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true'
    },
    connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 10000),
    requestTimeout: Math.max(120000, Number(process.env.MSSQL_REQUEST_TIMEOUT || 120000))
  }).connect();
  const transaction = new sql.Transaction(pool);

  try {
    const identity = await pool.request().query('SELECT DB_NAME() AS databaseName');
    if (identity.recordset[0]?.databaseName !== TARGET_DATABASE) throw new Error('Database kết nối không khớp với xác nhận.');
    const targetState = await pool.request().query("SELECT OBJECT_ID(N'dbo.nguoi_dung', N'U') AS newSchema, OBJECT_ID(N'dbo.users', N'U') AS oldSchema");
    if (targetState.recordset[0]?.newSchema && !targetState.recordset[0]?.oldSchema) {
      console.log(`Database ${TARGET_DATABASE} đã có schema tiếng Việt; không cần nâng cấp.`);
      return;
    }
    if (!targetState.recordset[0]?.oldSchema) throw new Error('Không thấy bảng nguồn dbo.users; dừng để tránh tạo nhầm schema.');

    const sourceCounts = {};
    for (const table of SOURCE_TABLES) {
      const count = await pool.request().query(`SELECT COUNT_BIG(*) AS total FROM dbo.[${table}]`);
      sourceCounts[table] = Number(count.recordset[0].total);
    }
    await pool.request().query(`
      IF EXISTS (SELECT userId FROM dbo.password_reset_tokens GROUP BY userId HAVING COUNT_BIG(*) > 1)
        THROW 51000, 'Có nhiều token đặt lại mật khẩu trên một tài khoản; cần xử lý trước khi gộp.', 1;
      IF EXISTS (SELECT 1 FROM dbo.market WHERE current_price <= 0 OR previous_price < 0)
        THROW 51000, 'Có giá thị trường không hợp lệ; dừng trước khi đổi schema.', 1;
      IF EXISTS (SELECT 1 FROM dbo.market_history WHERE price <= 0)
        THROW 51000, 'Có giá lịch sử không hợp lệ; dừng trước khi đổi schema.', 1;
    `);

    const batches = splitBatches(fs.readFileSync(path.join(__dirname, 'sql-schema-legacy.sql'), 'utf8'));
    const firstViewBatch = batches.findIndex((batch) => /^CREATE\s+VIEW\b/i.test(batch));
    if (firstViewBatch < 1) throw new Error('Không tách được schema tiếng Việt đời cũ từ sql-schema-legacy.sql.');
    const tableBatches = batches.slice(0, firstViewBatch);
    const viewBatches = batches.slice(firstViewBatch);

    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const request = () => new sql.Request(transaction);
    await request().query('SET XACT_ABORT ON;');
    const occupied = await request().query("SELECT COUNT_BIG(*) AS total FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND name IN (N'nguoi_dung',N'khu_vuc',N'linh_kien',N'cau_hinh',N'canh_bao_gia',N'gia_thi_truong',N'hoi_thoai_tin_nhan',N'ket_qua_quet',N'thong_bao',N'yeu_cau_ho_tro',N'vi_du_tu_van_ai',N'tham_khao_linh_kien_ai',N'du_lieu_huan_luyen_ai')");
    if (Number(occupied.recordset[0].total) > 0) throw new Error('Schema đích đã tồn tại một phần; dừng để tránh ghi đè.');
    for (const batch of tableBatches) await request().query(batch);

    await request().query(`
      INSERT INTO dbo.khu_vuc (ma_khu_vuc, ten_khu_vuc)
        SELECT id, name FROM dbo.areas;
      INSERT INTO dbo.nguoi_dung
        (ma_nguoi_dung, ten, email, ma_khu_vuc, mat_khau_bam, tuy_chon_json, token_dat_lai, token_het_han, token_da_dung)
        SELECT u.id, u.name, u.email, u.areaId, u.passwordHash, u.preferences, t.tokenHash, t.expiresAt, t.usedAt
        FROM dbo.users u
        OUTER APPLY (SELECT TOP (1) tokenHash, expiresAt, usedAt
                     FROM dbo.password_reset_tokens WHERE userId=u.id) t;
      INSERT INTO dbo.linh_kien
        (ma_linh_kien, nhom, ten_linh_kien, gia, dien_tieu_thu_w, de_cam_cpu, loai_ram, khuon_dang,
         chieu_dai_mm, chieu_dai_gpu_toi_da_mm, cong_suat_w, nguon_de_xuat_toi_thieu_w, tai_lieu_nguon)
        SELECT id, type, name, price, power, socket, ram, form, length, gpuLength, watts, recommendedPsuW, recommendedPsuSource
        FROM dbo.products;
      INSERT INTO dbo.cau_hinh
        (ma_cau_hinh, ma_nguoi_dung, ten_cau_hinh, ngan_sach, ma_khu_vuc, linh_kien_json, phien_ban, trang_thai, cap_nhat_luc)
        SELECT id, userId, name, budget, areaId, components, version, status, updatedAt FROM dbo.builds;
      INSERT INTO dbo.canh_bao_gia (ma_canh_bao, ma_nguoi_dung, ma_linh_kien, gia_muc_tieu, ma_khu_vuc)
        SELECT id, userId, productId, targetPrice, areaId FROM dbo.alerts;
      INSERT INTO dbo.thong_bao
        (ma_thong_bao, ma_nguoi_dung, tieu_de, noi_dung, da_doc, tao_luc, khoa_nguon)
        SELECT id, userId, title, message, [read], createdAt, sourceKey FROM dbo.notifications;
      INSERT INTO dbo.yeu_cau_ho_tro
        (ma_yeu_cau, ma_nguoi_dung, chu_de, email_lien_he, noi_dung, trang_thai, tao_luc)
        SELECT id, userId, topic, contactEmail, message, status, createdAt FROM dbo.support_requests;
      INSERT INTO dbo.vi_du_tu_van_ai (ma, chu_de, cau_hoi_mau, cau_tra_loi_mau, dang_dung, tao_luc)
        SELECT id, topic, userPrompt, assistantResponse, enabled, createdAt FROM dbo.ai_pc_examples;
      INSERT INTO dbo.tham_khao_linh_kien_ai
        (ten_tap_du_lieu, ma, loai_linh_kien, ten_san_pham, thong_so_json, nguon_tap, lien_ket_nguon,
         ma_commit, ngay_snapshot, kiem_chung_luc, giay_phep, ma_bam, dang_dung, tao_luc)
        SELECT datasetName, id, category, name, specsJson, sourceDataset, sourceUrl, sourceCommit,
               snapshotDate, lastVerified, license, contentHash, enabled, createdAt
        FROM dbo.ai_external_parts_reference;
      INSERT INTO dbo.du_lieu_huan_luyen_ai
        (ten_tap_du_lieu, ma, thu_tu, loai_vi_du, cau_hoi, cau_tra_loi, nguon_tap, lien_ket_nguon,
         nguon_goc_json, ma_bam, dang_dung, tao_luc)
        SELECT datasetName, id, ordinal, category, userPrompt, assistantResponse, sourceDataset, sourceUrl,
               provenanceJson, contentHash, enabled, createdAt FROM dbo.ai_training_examples;
      INSERT INTO dbo.gia_thi_truong (ma_khu_vuc, ma_linh_kien, loai_ban_ghi, ngay_chot, gia, gia_truoc)
        SELECT areaId, productId, N'hien_tai', CONVERT(DATE, '99991231'), current_price, previous_price FROM dbo.market;
      INSERT INTO dbo.gia_thi_truong (ma_khu_vuc, ma_linh_kien, loai_ban_ghi, ngay_chot, gia, cap_nhat_luc)
        SELECT areaId, productId, N'lich_su', snapshotDate, price, updatedAt FROM dbo.market_history;
      INSERT INTO dbo.hoi_thoai_tin_nhan (ma, ma_hoi_thoai, ma_nguoi_dung, vai_tro, noi_dung)
        SELECT id, id, userId, NULL, NULL FROM dbo.conversations;
      INSERT INTO dbo.hoi_thoai_tin_nhan (ma_hoi_thoai, ma_nguoi_dung, vai_tro, noi_dung, tao_luc)
        SELECT m.conversationId, c.userId, m.role, m.content, m.createdAt
        FROM dbo.messages m JOIN dbo.conversations c ON c.id=m.conversationId;
      INSERT INTO dbo.ket_qua_quet
        (ma_luot_quet, ma_nguoi_dung, trang_thai, ma_linh_kien_nhan_dien, da_xac_nhan, tao_luc,
         xac_nhan_luc, phan_tich_ai, mime_anh, du_lieu_anh, ung_vien_json)
        SELECT s.id, s.userId, s.status, s.detectedProductId, s.confirmedByUser, s.createdAt,
               s.confirmedAt, s.analysis, s.imageMimeType, s.imageData, COALESCE(c.candidates, N'[]')
        FROM dbo.scans s
        OUTER APPLY (SELECT sc.productId, sc.model, sc.confidence
                     FROM dbo.scan_candidates sc WHERE sc.scanId=s.id FOR JSON PATH) c(candidates);
    `);

    for (const [oldName, newName] of RENAMED_SOURCES) {
      const r = request().input('oldName', sql.NVarChar(256), `dbo.${oldName}`).input('newName', sql.NVarChar(128), newName);
      await r.query("EXEC sys.sp_rename @oldName, @newName, 'OBJECT';");
    }
    for (const batch of viewBatches) await request().query(batch);

    const checks = [
      ['users', 'SELECT COUNT_BIG(*) AS total FROM dbo.nguoi_dung'],
      ['areas', 'SELECT COUNT_BIG(*) AS total FROM dbo.khu_vuc'],
      ['products', 'SELECT COUNT_BIG(*) AS total FROM dbo.linh_kien'],
      ['builds', 'SELECT COUNT_BIG(*) AS total FROM dbo.cau_hinh'],
      ['alerts', 'SELECT COUNT_BIG(*) AS total FROM dbo.canh_bao_gia'],
      ['notifications', 'SELECT COUNT_BIG(*) AS total FROM dbo.thong_bao'],
      ['support_requests', 'SELECT COUNT_BIG(*) AS total FROM dbo.yeu_cau_ho_tro'],
      ['ai_pc_examples', 'SELECT COUNT_BIG(*) AS total FROM dbo.vi_du_tu_van_ai'],
      ['ai_external_parts_reference', 'SELECT COUNT_BIG(*) AS total FROM dbo.tham_khao_linh_kien_ai'],
      ['ai_training_examples', 'SELECT COUNT_BIG(*) AS total FROM dbo.du_lieu_huan_luyen_ai'],
      ['market', "SELECT COUNT_BIG(*) AS total FROM dbo.gia_thi_truong WHERE loai_ban_ghi=N'hien_tai'"],
      ['market_history', "SELECT COUNT_BIG(*) AS total FROM dbo.gia_thi_truong WHERE loai_ban_ghi=N'lich_su'"],
      ['conversations', 'SELECT COUNT_BIG(*) AS total FROM dbo.hoi_thoai_tin_nhan WHERE ma=ma_hoi_thoai AND vai_tro IS NULL'],
      ['messages', 'SELECT COUNT_BIG(*) AS total FROM dbo.hoi_thoai_tin_nhan WHERE vai_tro IS NOT NULL'],
      ['scans', 'SELECT COUNT_BIG(*) AS total FROM dbo.ket_qua_quet'],
      ['scan_candidates', 'SELECT COUNT_BIG(*) AS total FROM dbo.scan_candidates'],
      ['password_reset_tokens', 'SELECT COUNT_BIG(*) AS total FROM dbo.password_reset_tokens']
    ];
    const actual = {};
    for (const [key, query] of checks) {
      const result = await request().query(query);
      actual[key] = Number(result.recordset[0].total);
      if (actual[key] !== sourceCounts[key]) throw new Error(`Đối chiếu số dòng thất bại ở ${key}: ${sourceCounts[key]} -> ${actual[key]}.`);
    }

    if (process.argv.includes('--dry-run')) {
      await transaction.rollback();
      console.log(JSON.stringify({ database: TARGET_DATABASE, status: 'dry_run_rolled_back', rowsPreserved: actual, legacyTablesWouldBeRetainedForVerification: RENAMED_SOURCES.map(([, name]) => name) }, null, 2));
      return;
    }
    await transaction.commit();
    console.log(JSON.stringify({ database: TARGET_DATABASE, status: 'migrated', rowsPreserved: actual, legacyTablesRetainedForVerification: RENAMED_SOURCES.map(([, name]) => name) }, null, 2));
  } catch (error) {
    try { await transaction.rollback(); } catch { /* SQL Server may have rolled back after XACT_ABORT. */ }
    throw error;
  } finally {
    await pool.close();
  }
}

migrate().catch((error) => {
  console.error(`Không chuyển schema SQL sang tiếng Việt: ${error.message}`);
  process.exitCode = 1;
});
