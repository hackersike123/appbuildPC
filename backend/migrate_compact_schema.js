// Chuyển schema PCBuild 22 bảng sang schema compact 13 bảng, giữ nguyên dữ liệu.
require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });

const fs = require('node:fs');
const path = require('node:path');
const sql = require('mssql');

const TARGET = 'PCBuildLocal';
const TABLES = [
  'khu_vuc', 'nguoi_dung', 'linh_kien', 'cau_hinh', 'canh_bao_gia', 'gia_thi_truong',
  'hoi_thoai_tin_nhan', 'ket_qua_quet', 'thong_bao', 'yeu_cau_ho_tro', 'vi_du_tu_van_ai',
  'tham_khao_linh_kien_ai', 'du_lieu_huan_luyen_ai', 'tin_dang', 'anh_tin_dang', 'de_nghi',
  'tin_nhan_trao_doi', 'noi_dung_cong_dong', 'tuong_tac', 'bao_cao_noi_dung',
  'nhat_ky_dieu_phoi', 'chia_se_cau_hinh',
];
const VIEWS = [
  'ai_external_parts_reference', 'ai_pc_examples', 'ai_training_examples', 'alerts', 'areas',
  'builds', 'conversations', 'market', 'market_history', 'messages', 'notifications',
  'password_reset_tokens', 'products', 'scan_candidates', 'scans', 'support_requests', 'users',
];
const BACKUP_PREFIX = 'pcbuild_precompact_';

function parseMode() {
  if (!process.argv.includes(`--target=${TARGET}`) || process.env.MSSQL_DATABASE !== TARGET) {
    throw new Error(`Từ chối chạy. Cần --target=${TARGET} và backend/.env trỏ đúng database.`);
  }
  const modes = ['--dry-run', '--apply', '--cleanup-backup'].filter((flag) => process.argv.includes(flag));
  if (modes.length !== 1) throw new Error('Chọn đúng một chế độ: --dry-run, --apply hoặc --cleanup-backup.');
  return modes[0];
}

function qi(identifier) {
  return `[${String(identifier).replace(/]/g, ']]')}]`;
}

function splitBatches(source) {
  return source.split(/^\s*GO\s*$/gim).map((batch) => batch.trim()).filter(Boolean);
}

function sourceName(table, prefix = '') {
  return `dbo.${qi(`${prefix}${table}`)}`;
}

async function tableNames(pool, prefix = '') {
  const result = await pool.request()
    .input('prefix', sql.NVarChar(64), prefix)
    .query("SELECT name FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND name<>N'sysdiagrams' AND (@prefix=N'' OR name LIKE @prefix+N'%') ORDER BY name");
  return result.recordset.map((row) => row.name);
}

async function rowCount(pool, table, prefix = '') {
  const result = await pool.request().query(`SELECT COUNT_BIG(*) AS n FROM ${sourceName(table, prefix)}`);
  return Number(result.recordset[0].n);
}

async function readSourceCounts(pool, prefix = '') {
  const counts = {};
  for (const table of TABLES) counts[table] = await rowCount(pool, table, prefix);
  return counts;
}

async function assertLegacySchema(pool) {
  const currentTables = await tableNames(pool);
  if (currentTables.length !== TABLES.length || TABLES.some((name) => !currentTables.includes(name))) {
    throw new Error('Schema nguồn không khớp chính xác 22 bảng PCBuild đã kiểm kê; không thay đổi gì.');
  }
  const viewResult = await pool.request().query("SELECT name FROM sys.views WHERE schema_id=SCHEMA_ID(N'dbo') ORDER BY name");
  const viewNames = viewResult.recordset.map((row) => row.name);
  if (viewNames.length !== VIEWS.length || VIEWS.some((name) => !viewNames.includes(name))) {
    throw new Error('Các view nguồn đã thay đổi so với schema đã kiểm kê; không thay đổi gì.');
  }
  const targetNames = await pool.request().query("SELECT name FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND name LIKE N'pcbuild_precompact_%'");
  if (targetNames.recordset.length) throw new Error('Đã có bảng backup compact từ lượt trước; hãy dùng --cleanup-backup sau khi xác minh.');
  const identity = await pool.request().query('SELECT DB_NAME() AS name');
  if (identity.recordset[0]?.name !== TARGET) throw new Error('Kết nối không trỏ đúng PCBuildLocal.');
  const areaRows = await pool.request().query('SELECT ma_khu_vuc,ten_khu_vuc FROM dbo.khu_vuc ORDER BY ma_khu_vuc');
  const areas = areaRows.recordset.map((row) => `${row.ma_khu_vuc}:${row.ten_khu_vuc}`);
  const expectedAreas = ['danang:Đà Nẵng', 'hanoi:Hà Nội', 'hcm:TP. Hồ Chí Minh'];
  if (JSON.stringify(areas) !== JSON.stringify(expectedAreas)) throw new Error('Danh sách khu vực không khớp giá trị cố định dùng cho view compact.');
  const integrity = await pool.request().query(`
    SELECT
      (SELECT COUNT_BIG(*) FROM dbo.nguoi_dung WHERE tuy_chon_json IS NOT NULL AND ISJSON(tuy_chon_json)<>1) AS bad_user_json,
      (SELECT COUNT_BIG(*) FROM dbo.ket_qua_quet WHERE ISJSON(ung_vien_json)<>1) AS bad_scan_json,
      (SELECT COUNT_BIG(*) FROM dbo.tham_khao_linh_kien_ai WHERE ISJSON(thong_so_json)<>1) AS bad_reference_json,
      (SELECT COUNT_BIG(*) FROM dbo.du_lieu_huan_luyen_ai WHERE ISJSON(nguon_goc_json)<>1) AS bad_training_json,
      (SELECT COUNT_BIG(*) FROM dbo.chia_se_cau_hinh WHERE ISJSON(ban_chup_json)<>1) AS bad_share_json,
      (SELECT COUNT_BIG(*) FROM dbo.cau_hinh WHERE linh_kien_json IS NOT NULL AND ISJSON(linh_kien_json)<>1) AS bad_build_json,
      (SELECT COUNT_BIG(*) FROM dbo.canh_bao_gia a JOIN dbo.thong_bao n ON n.ma_thong_bao=a.ma_canh_bao) AS event_id_collisions,
      (SELECT COUNT_BIG(*) FROM dbo.tin_dang l JOIN dbo.noi_dung_cong_dong c ON c.ma_noi_dung=l.ma_tin_dang) AS content_id_collisions,
      (SELECT COUNT_BIG(*) FROM dbo.gia_thi_truong WHERE gia<=0 OR gia_truoc<0) AS bad_market_prices;
  `);
  if (Object.values(integrity.recordset[0]).some((value) => Number(value) > 0)) {
    throw new Error('Có JSON/giá/ID trùng không an toàn để hợp nhất; dữ liệu chưa bị thay đổi.');
  }
}

async function createChecksummedBackup(pool) {
  const result = await pool.request().query("SELECT CAST(SERVERPROPERTY(N'InstanceDefaultBackupPath') AS NVARCHAR(4000)) AS directory");
  const directory = String(result.recordset[0]?.directory || '').replace(/[\\/]+$/, '');
  if (!directory) throw new Error('SQL Server chưa cấu hình thư mục backup mặc định; dừng trước khi thay schema.');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const separator = directory.includes('\\') ? '\\' : '/';
  const backupPath = `${directory}${separator}PCBuildLocal_compact_${stamp}.bak`;
  await pool.request()
    .input('backupPath', sql.NVarChar(4000), backupPath)
    .query('BACKUP DATABASE [PCBuildLocal] TO DISK=@backupPath WITH COPY_ONLY, COMPRESSION, CHECKSUM, INIT;');
  const check = await pool.request()
    .input('backupPath', sql.NVarChar(4000), backupPath)
    .query(`SELECT TOP (1) s.backup_finish_date,s.backup_size,s.has_backup_checksums,s.is_copy_only
            FROM msdb.dbo.backupset s
            JOIN msdb.dbo.backupmediafamily m ON m.media_set_id=s.media_set_id
            WHERE s.database_name=N'PCBuildLocal' AND m.physical_device_name=@backupPath
            ORDER BY s.backup_finish_date DESC`);
  const record = check.recordset[0];
  if (!record?.backup_finish_date || Number(record.backup_size) < 1 || !record.has_backup_checksums || !record.is_copy_only) {
    throw new Error('SQL Server chưa ghi nhận backup COPY_ONLY có checksum hoàn tất; dừng trước khi đổi schema.');
  }
  return backupPath;
}

async function dropLegacyViews(transaction) {
  for (const name of VIEWS) {
    await transaction.request().query(`DROP VIEW dbo.${qi(name)}`);
  }
}

async function removeBackupConstraints(transaction) {
  const constraints = await transaction.request().query(`
    SELECT t.name AS tableName, o.name AS constraintName
    FROM sys.objects o JOIN sys.tables t ON t.object_id=o.parent_object_id
    WHERE t.schema_id=SCHEMA_ID(N'dbo') AND t.name IN (${TABLES.map((name) => `N'${name}'`).join(',')})
      AND o.type = 'F';
  `);
  for (const row of constraints.recordset) {
    await transaction.request().query(`ALTER TABLE dbo.${qi(row.tableName)} DROP CONSTRAINT ${qi(row.constraintName)}`);
  }
  const remaining = await transaction.request().query(`
    SELECT t.name AS tableName, o.name AS constraintName
    FROM sys.objects o JOIN sys.tables t ON t.object_id=o.parent_object_id
    WHERE t.schema_id=SCHEMA_ID(N'dbo') AND t.name IN (${TABLES.map((name) => `N'${name}'`).join(',')})
      AND o.type IN ('PK','UQ','C','D');
  `);
  for (const row of remaining.recordset) {
    await transaction.request().query(`ALTER TABLE dbo.${qi(row.tableName)} DROP CONSTRAINT ${qi(row.constraintName)}`);
  }
}

async function renameLegacyTables(transaction) {
  for (const name of TABLES) {
    await transaction.request()
      .input('oldName', sql.NVarChar(256), `dbo.${name}`)
      .input('newName', sql.NVarChar(128), `${BACKUP_PREFIX}${name}`)
      .query("EXEC sys.sp_rename @oldName,@newName,'OBJECT';");
  }
}

async function createCompactSchema(transaction) {
  const ddl = fs.readFileSync(path.join(__dirname, 'sql-schema.sql'), 'utf8');
  const batches = splitBatches(ddl);
  if ((ddl.match(/^CREATE\s+TABLE\s+dbo\./gim) || []).length !== 13) {
    throw new Error('sql-schema.sql phải tạo đúng 13 bảng vật lý trước khi nâng cấp.');
  }
  for (const batch of batches) await transaction.request().query(batch);
}

async function copyRows(transaction) {
  const t = (name) => sourceName(name, BACKUP_PREFIX);
  await transaction.request().query(`
    INSERT dbo.nguoi_dung
      (ma_nguoi_dung,ten,email,ma_khu_vuc,mat_khau_bam,tuy_chon_json,token_dat_lai,token_het_han,token_da_dung,vai_tro,gioi_thieu)
    SELECT ma_nguoi_dung,ten,email,ma_khu_vuc,mat_khau_bam,tuy_chon_json,token_dat_lai,token_het_han,token_da_dung,vai_tro,gioi_thieu FROM ${t('nguoi_dung')};

    INSERT dbo.linh_kien
      (ma_linh_kien,nhom,ten_linh_kien,gia,dien_tieu_thu_w,de_cam_cpu,loai_ram,khuon_dang,chieu_dai_mm,chieu_dai_gpu_toi_da_mm,cong_suat_w,nguon_de_xuat_toi_thieu_w,tai_lieu_nguon)
    SELECT ma_linh_kien,nhom,ten_linh_kien,gia,dien_tieu_thu_w,de_cam_cpu,loai_ram,khuon_dang,chieu_dai_mm,chieu_dai_gpu_toi_da_mm,cong_suat_w,nguon_de_xuat_toi_thieu_w,tai_lieu_nguon FROM ${t('linh_kien')};

    INSERT dbo.cau_hinh
      (ma_cau_hinh,ma_nguoi_dung,ten_cau_hinh,ngan_sach,ma_khu_vuc,linh_kien_json,chia_se_json,phien_ban,trang_thai,cap_nhat_luc)
    SELECT b.ma_cau_hinh,b.ma_nguoi_dung,b.ten_cau_hinh,b.ngan_sach,b.ma_khu_vuc,b.linh_kien_json,COALESCE(s.shares,N'[]'),b.phien_ban,b.trang_thai,b.cap_nhat_luc
    FROM ${t('cau_hinh')} b
    OUTER APPLY (
      SELECT s.ma_chia_se AS id,s.ma_bam_token AS tokenHash,JSON_QUERY(s.ban_chup_json) AS snapshot,
             s.tao_luc AS createdAt,s.het_han_luc AS expiresAt,s.thu_hoi_luc AS revokedAt
      FROM ${t('chia_se_cau_hinh')} s WHERE s.ma_cau_hinh=b.ma_cau_hinh
      FOR JSON PATH
    ) s(shares);

    INSERT dbo.su_kien_nguoi_dung
      (ma_su_kien,ma_nguoi_dung,loai_su_kien,ma_linh_kien,gia_muc_tieu,ma_khu_vuc,tao_luc)
    SELECT ma_canh_bao,ma_nguoi_dung,N'alert',ma_linh_kien,gia_muc_tieu,ma_khu_vuc,SYSUTCDATETIME() FROM ${t('canh_bao_gia')};
    INSERT dbo.su_kien_nguoi_dung
      (ma_su_kien,ma_nguoi_dung,loai_su_kien,tieu_de,noi_dung,da_doc,tao_luc,khoa_nguon)
    SELECT ma_thong_bao,ma_nguoi_dung,N'notification',tieu_de,noi_dung,da_doc,tao_luc,khoa_nguon FROM ${t('thong_bao')};

    INSERT dbo.gia_thi_truong(ma_khu_vuc,ma_linh_kien,loai_ban_ghi,ngay_chot,gia,gia_truoc,cap_nhat_luc)
    SELECT ma_khu_vuc,ma_linh_kien,loai_ban_ghi,ngay_chot,gia,gia_truoc,cap_nhat_luc FROM ${t('gia_thi_truong')};

    INSERT dbo.hoi_thoai_tin_nhan(ma,ma_hoi_thoai,ma_nguoi_dung,loai_dong,vai_tro,noi_dung,tao_luc)
    SELECT ma,ma_hoi_thoai,ma_nguoi_dung,
           CASE WHEN ma=ma_hoi_thoai AND vai_tro IS NULL AND noi_dung IS NULL THEN N'conversation' ELSE N'message' END,
           vai_tro,noi_dung,tao_luc FROM ${t('hoi_thoai_tin_nhan')};
    INSERT dbo.hoi_thoai_tin_nhan(ma,ma_hoi_thoai,ma_nguoi_dung,loai_dong,noi_dung,chu_de,email_lien_he,trang_thai,tao_luc)
    SELECT ma_yeu_cau,ma_yeu_cau,ma_nguoi_dung,N'support',noi_dung,chu_de,email_lien_he,trang_thai,tao_luc FROM ${t('yeu_cau_ho_tro')};

    INSERT dbo.ket_qua_quet
      (ma_luot_quet,ma_nguoi_dung,trang_thai,ma_linh_kien_nhan_dien,da_xac_nhan,tao_luc,xac_nhan_luc,phan_tich_ai,mime_anh,du_lieu_anh,ung_vien_json)
    SELECT ma_luot_quet,ma_nguoi_dung,trang_thai,ma_linh_kien_nhan_dien,da_xac_nhan,tao_luc,xac_nhan_luc,phan_tich_ai,mime_anh,du_lieu_anh,ung_vien_json FROM ${t('ket_qua_quet')};

    INSERT dbo.du_lieu_ai(loai_du_lieu,ten_tap_du_lieu,ma,chu_de,cau_hoi,cau_tra_loi,dang_dung,tao_luc)
    SELECT N'example',N'runtime',ma,chu_de,cau_hoi_mau,cau_tra_loi_mau,dang_dung,tao_luc FROM ${t('vi_du_tu_van_ai')};
    INSERT dbo.du_lieu_ai(loai_du_lieu,ten_tap_du_lieu,ma,loai_linh_kien,ten_san_pham,thong_so_json,nguon_tap,lien_ket_nguon,ma_commit,ngay_snapshot,kiem_chung_luc,giay_phep,ma_bam,dang_dung,tao_luc)
    SELECT N'reference',ten_tap_du_lieu,ma,loai_linh_kien,ten_san_pham,thong_so_json,nguon_tap,lien_ket_nguon,ma_commit,ngay_snapshot,kiem_chung_luc,giay_phep,ma_bam,dang_dung,tao_luc FROM ${t('tham_khao_linh_kien_ai')};
    INSERT dbo.du_lieu_ai(loai_du_lieu,ten_tap_du_lieu,ma,chu_de,cau_hoi,cau_tra_loi,thu_tu,nguon_tap,lien_ket_nguon,nguon_goc_json,ma_bam,dang_dung,tao_luc)
    SELECT N'training',ten_tap_du_lieu,ma,loai_vi_du,cau_hoi,cau_tra_loi,thu_tu,nguon_tap,lien_ket_nguon,nguon_goc_json,ma_bam,dang_dung,tao_luc FROM ${t('du_lieu_huan_luyen_ai')};

    INSERT dbo.noi_dung(ma_noi_dung,ma_tac_gia,loai_noi_dung,ma_khu_vuc,trang_thai,an,du_lieu_json,tao_luc,cap_nhat_luc)
    SELECT ma_tin_dang,ma_nguoi_dung,N'listing',ma_khu_vuc,trang_thai,0,
           (SELECT ma_linh_kien AS catalog,nhom_linh_kien AS category,tieu_de AS title,model,tinh_trang_hang AS condition,loai_giao_dich AS trade,gia_chao AS price,mo_ta AS description,trang_thai_truoc_khi_an AS moderationPreviousStatus FOR JSON PATH,WITHOUT_ARRAY_WRAPPER,INCLUDE_NULL_VALUES),
           tao_luc,cap_nhat_luc FROM ${t('tin_dang')};
    INSERT dbo.noi_dung(ma_noi_dung,ma_tac_gia,loai_noi_dung,ma_noi_dung_cha,an,du_lieu_json,tao_luc,cap_nhat_luc)
    SELECT ma_noi_dung,ma_tac_gia,loai_noi_dung,ma_bai_viet,an,
           (SELECT chu_de AS topic,tieu_de AS title,noi_dung AS body FOR JSON PATH,WITHOUT_ARRAY_WRAPPER,INCLUDE_NULL_VALUES),
           tao_luc,cap_nhat_luc FROM ${t('noi_dung_cong_dong')} WHERE loai_noi_dung=N'post';
    INSERT dbo.noi_dung(ma_noi_dung,ma_tac_gia,loai_noi_dung,ma_noi_dung_cha,an,du_lieu_json,tao_luc,cap_nhat_luc)
    SELECT ma_noi_dung,ma_tac_gia,loai_noi_dung,ma_bai_viet,an,
           (SELECT noi_dung AS body FOR JSON PATH,WITHOUT_ARRAY_WRAPPER),
           tao_luc,cap_nhat_luc FROM ${t('noi_dung_cong_dong')} WHERE loai_noi_dung=N'comment';
    INSERT dbo.anh_tin_dang(ma_anh,ma_tin_dang,ma_nguoi_tai,khoa_luu_tru,mime_type,kich_thuoc,het_han_luc,tao_luc)
    SELECT ma_anh,ma_tin_dang,ma_nguoi_tai,khoa_luu_tru,mime_type,kich_thuoc,het_han_luc,tao_luc FROM ${t('anh_tin_dang')};

    INSERT dbo.de_nghi(ma_de_nghi,ma_tin_dang,ma_nguoi_gui,loai_de_nghi,gia_de_nghi,noi_dung_doi,tin_nhan_json,trang_thai,tao_luc,cap_nhat_luc)
    SELECT o.ma_de_nghi,o.ma_tin_dang,o.ma_nguoi_gui,o.loai_de_nghi,o.gia_de_nghi,o.noi_dung_doi,COALESCE(m.messages,N'[]'),o.trang_thai,o.tao_luc,o.cap_nhat_luc
    FROM ${t('de_nghi')} o
    OUTER APPLY (
      SELECT m.ma_tin_nhan AS id,m.ma_nguoi_gui AS senderId,m.noi_dung AS [text],m.tao_luc AS createdAt
      FROM ${t('tin_nhan_trao_doi')} m WHERE m.ma_de_nghi=o.ma_de_nghi
      ORDER BY m.tao_luc,m.ma_tin_nhan FOR JSON PATH
    ) m(messages);

    INSERT dbo.tuong_tac(ma_tuong_tac,ma_nguoi_dung,loai_doi_tuong,ma_doi_tuong,loai_tuong_tac,tao_luc)
    SELECT ma_tuong_tac,ma_nguoi_dung,loai_doi_tuong,ma_doi_tuong,loai_tuong_tac,tao_luc FROM ${t('tuong_tac')};
    INSERT dbo.bao_cao_noi_dung(ma_bao_cao,ma_nguoi_bao_cao,loai_doi_tuong,ma_doi_tuong,tieu_de_chup,ly_do,chi_tiet,trang_thai,hanh_dong,ly_do_xu_ly,ma_dieu_phoi_vien,lich_su_json,tao_luc,xu_ly_luc)
    SELECT r.ma_bao_cao,r.ma_nguoi_bao_cao,r.loai_doi_tuong,r.ma_doi_tuong,r.tieu_de_chup,r.ly_do,r.chi_tiet,r.trang_thai,r.hanh_dong,r.ly_do_xu_ly,r.ma_dieu_phoi_vien,COALESCE(h.history,N'[]'),r.tao_luc,r.xu_ly_luc
    FROM ${t('bao_cao_noi_dung')} r
    OUTER APPLY (
      SELECT h.ma_nhat_ky AS id,h.ma_dieu_phoi_vien AS moderatorId,h.hanh_dong AS action,h.ly_do AS reason,h.tao_luc AS createdAt
      FROM ${t('nhat_ky_dieu_phoi')} h WHERE h.ma_bao_cao=r.ma_bao_cao
      ORDER BY h.tao_luc,h.ma_nhat_ky FOR JSON PATH
    ) h(history);
  `);
}

async function verifyMapping(connection, prefix, sourceCounts) {
  const t = (name) => sourceName(name, prefix);
  const checks = [
    ['users', 'SELECT COUNT_BIG(*) AS n FROM dbo.users'],
    ['areas', 'SELECT COUNT_BIG(*) AS n FROM dbo.areas'],
    ['products', 'SELECT COUNT_BIG(*) AS n FROM dbo.products'],
    ['builds', 'SELECT COUNT_BIG(*) AS n FROM dbo.builds'],
    ['alerts', 'SELECT COUNT_BIG(*) AS n FROM dbo.alerts'],
    ['notifications', 'SELECT COUNT_BIG(*) AS n FROM dbo.notifications'],
    ['support_requests', 'SELECT COUNT_BIG(*) AS n FROM dbo.support_requests'],
    ['ai_pc_examples', 'SELECT COUNT_BIG(*) AS n FROM dbo.ai_pc_examples'],
    ['ai_external_parts_reference', 'SELECT COUNT_BIG(*) AS n FROM dbo.ai_external_parts_reference'],
    ['ai_training_examples', 'SELECT COUNT_BIG(*) AS n FROM dbo.ai_training_examples'],
    ['market', 'SELECT COUNT_BIG(*) AS n FROM dbo.market'],
    ['market_history', 'SELECT COUNT_BIG(*) AS n FROM dbo.market_history'],
    ['conversations', 'SELECT COUNT_BIG(*) AS n FROM dbo.conversations'],
    ['messages', 'SELECT COUNT_BIG(*) AS n FROM dbo.messages'],
    ['scans', 'SELECT COUNT_BIG(*) AS n FROM dbo.scans'],
    ['scan_candidates', 'SELECT COUNT_BIG(*) AS n FROM dbo.scan_candidates'],
    ['password_reset_tokens', 'SELECT COUNT_BIG(*) AS n FROM dbo.password_reset_tokens'],
    ['tin_dang', 'SELECT COUNT_BIG(*) AS n FROM dbo.tin_dang'],
    ['anh_tin_dang', 'SELECT COUNT_BIG(*) AS n FROM dbo.anh_tin_dang'],
    ['de_nghi', 'SELECT COUNT_BIG(*) AS n FROM dbo.de_nghi'],
    ['tin_nhan_trao_doi', 'SELECT COUNT_BIG(*) AS n FROM dbo.tin_nhan_trao_doi'],
    ['noi_dung_cong_dong', 'SELECT COUNT_BIG(*) AS n FROM dbo.noi_dung_cong_dong'],
    ['tuong_tac', 'SELECT COUNT_BIG(*) AS n FROM dbo.tuong_tac'],
    ['bao_cao_noi_dung', 'SELECT COUNT_BIG(*) AS n FROM dbo.bao_cao_noi_dung'],
    ['nhat_ky_dieu_phoi', 'SELECT COUNT_BIG(*) AS n FROM dbo.nhat_ky_dieu_phoi'],
    ['chia_se_cau_hinh', 'SELECT COUNT_BIG(*) AS n FROM dbo.chia_se_cau_hinh'],
  ];
  const actual = {};
  for (const [name, query] of checks) {
    const result = await connection.request().query(query);
    actual[name] = Number(result.recordset[0].n);
  }
  const expected = {
    users: sourceCounts.nguoi_dung,
    areas: sourceCounts.khu_vuc,
    products: sourceCounts.linh_kien,
    builds: sourceCounts.cau_hinh,
    alerts: sourceCounts.canh_bao_gia,
    notifications: sourceCounts.thong_bao,
    support_requests: sourceCounts.yeu_cau_ho_tro,
    ai_pc_examples: sourceCounts.vi_du_tu_van_ai,
    ai_external_parts_reference: sourceCounts.tham_khao_linh_kien_ai,
    ai_training_examples: sourceCounts.du_lieu_huan_luyen_ai,
    market: null,
    market_history: null,
    conversations: null,
    messages: null,
    scans: sourceCounts.ket_qua_quet,
    scan_candidates: null,
    password_reset_tokens: null,
    tin_dang: sourceCounts.tin_dang,
    anh_tin_dang: sourceCounts.anh_tin_dang,
    de_nghi: sourceCounts.de_nghi,
    tin_nhan_trao_doi: sourceCounts.tin_nhan_trao_doi,
    noi_dung_cong_dong: sourceCounts.noi_dung_cong_dong,
    tuong_tac: sourceCounts.tuong_tac,
    bao_cao_noi_dung: sourceCounts.bao_cao_noi_dung,
    nhat_ky_dieu_phoi: sourceCounts.nhat_ky_dieu_phoi,
    chia_se_cau_hinh: sourceCounts.chia_se_cau_hinh,
  };
  const scalarChecks = [
    ['market', sourceCounts.gia_thi_truong, `SELECT COUNT_BIG(*) AS n FROM ${t('gia_thi_truong')} WHERE loai_ban_ghi=N'hien_tai'`],
    ['market_history', sourceCounts.gia_thi_truong, `SELECT COUNT_BIG(*) AS n FROM ${t('gia_thi_truong')} WHERE loai_ban_ghi=N'lich_su'`],
    ['conversations', null, `SELECT COUNT_BIG(*) AS n FROM ${t('hoi_thoai_tin_nhan')} WHERE ma=ma_hoi_thoai AND vai_tro IS NULL AND noi_dung IS NULL`],
    ['messages', null, `SELECT COUNT_BIG(*) AS n FROM ${t('hoi_thoai_tin_nhan')} WHERE vai_tro IS NOT NULL`],
    ['scan_candidates', null, `SELECT COUNT_BIG(*) AS n FROM ${t('ket_qua_quet')} q CROSS APPLY OPENJSON(q.ung_vien_json)`],
    ['password_reset_tokens', null, `SELECT COUNT_BIG(*) AS n FROM ${t('nguoi_dung')} WHERE token_dat_lai IS NOT NULL`],
  ];
  for (const [name, _unused, query] of scalarChecks) {
    const r = await connection.request().query(query);
    expected[name] = Number(r.recordset[0].n);
  }
  const checksByKind = await connection.request().query(`
    SELECT
      (SELECT COUNT_BIG(*) FROM ${t('gia_thi_truong')} WHERE loai_ban_ghi=N'hien_tai') AS currentPrices,
      (SELECT COUNT_BIG(*) FROM ${t('gia_thi_truong')} WHERE loai_ban_ghi=N'lich_su') AS historyPrices;
  `);
  expected.market = Number(checksByKind.recordset[0].currentPrices);
  expected.market_history = Number(checksByKind.recordset[0].historyPrices);

  for (const [name, expectedCount] of Object.entries(expected)) {
    if (actual[name] !== Number(expectedCount)) throw new Error(`Đối chiếu dữ liệu ${name} thất bại (${expectedCount} -> ${actual[name]}).`);
  }
  return actual;
}

async function compactCounts(pool) {
  const r = await pool.request().query(`
    SELECT (SELECT COUNT_BIG(*) FROM sys.tables WHERE schema_id=SCHEMA_ID(N'dbo') AND name<>N'sysdiagrams' AND name NOT LIKE N'${BACKUP_PREFIX}%') AS tables,
           (SELECT COUNT_BIG(*) FROM dbo.noi_dung) AS contentRows,
           (SELECT COUNT_BIG(*) FROM dbo.du_lieu_ai) AS aiRows,
           (SELECT COUNT_BIG(*) FROM dbo.su_kien_nguoi_dung) AS eventRows;
  `);
  return r.recordset[0];
}

async function migrate(pool, mode) {
  if (mode === '--cleanup-backup') {
    const backups = await tableNames(pool, BACKUP_PREFIX);
    if (backups.length !== TABLES.length || TABLES.some((name) => !backups.includes(`${BACKUP_PREFIX}${name}`))) {
      throw new Error('Không thấy đủ 22 bảng precompact để đối chiếu; không xóa backup.');
    }
    const sourceCounts = await readSourceCounts(pool, BACKUP_PREFIX);
    await verifyMapping(pool, BACKUP_PREFIX, sourceCounts);
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      for (const name of TABLES) await transaction.request().query(`DROP TABLE dbo.${qi(`${BACKUP_PREFIX}${name}`)}`);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback().catch(() => {});
      throw error;
    }
    return { status: 'compact_backup_removed', tables: Number((await compactCounts(pool)).tables) };
  }

  await assertLegacySchema(pool);
  const sourceCounts = await readSourceCounts(pool);
  if (mode === '--apply') {
    const backupPath = await createChecksummedBackup(pool);
    const outcome = await migrateTransaction(pool, sourceCounts, false);
    return { ...outcome, checksummedBackupPath: backupPath };
  }
  return migrateTransaction(pool, sourceCounts, true);
}

async function migrateTransaction(pool, sourceCounts, dryRun) {
  const transaction = new sql.Transaction(pool);
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    await transaction.request().query('SET XACT_ABORT ON;');
    await dropLegacyViews(transaction);
    await removeBackupConstraints(transaction);
    await renameLegacyTables(transaction);
    await createCompactSchema(transaction);
    await copyRows(transaction);
    const sourceBackupCounts = await readSourceCounts(transaction, BACKUP_PREFIX);
    const rowCounts = await verifyMapping(transaction, '', sourceBackupCounts);
    const counts = await compactCounts(transaction);
    if (Number(counts.tables) !== 13) throw new Error(`Schema sau chuyển đổi có ${counts.tables} bảng, cần đúng 13.`);
    const result = {
      database: TARGET,
      status: dryRun ? 'dry_run_rolled_back' : 'compact_schema_ready_for_smoke_test',
      physicalTables: 13,
      compatibilityViews: 30,
      rowCounts,
    };
    if (dryRun) await transaction.rollback();
    else await transaction.commit();
    return result;
  } catch (error) {
    await transaction.rollback().catch(() => {});
    throw error;
  }
}

async function main() {
  const mode = parseMode();
  const pool = await new sql.ConnectionPool({
    server: process.env.MSSQL_SERVER,
    port: Number(process.env.MSSQL_PORT),
    user: process.env.MSSQL_USER,
    password: process.env.MSSQL_PASSWORD,
    database: TARGET,
    options: {
      encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
      trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true',
    },
    connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 10000),
    requestTimeout: Math.max(600000, Number(process.env.MSSQL_REQUEST_TIMEOUT || 600000)),
  }).connect();
  try {
    const result = await migrate(pool, mode);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await pool.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Không rút gọn schema SQL: ${error.code || error.name || 'Error'}: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { TABLES, VIEWS, parseMode, splitBatches, verifyMapping };
