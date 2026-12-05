-- Schema PCBuild tiếng Việt. Chỉ chạy trên database mới, trống.
-- Các view tiếng Anh phía sau giữ tương thích cho REST API hiện tại.

CREATE TABLE dbo.khu_vuc (
  ma_khu_vuc NVARCHAR(16) NOT NULL CONSTRAINT PK_khu_vuc PRIMARY KEY,
  ten_khu_vuc NVARCHAR(100) NOT NULL
);
GO

CREATE TABLE dbo.nguoi_dung (
  ma_nguoi_dung NVARCHAR(64) NOT NULL CONSTRAINT PK_nguoi_dung PRIMARY KEY,
  ten NVARCHAR(100) NOT NULL,
  email NVARCHAR(255) NOT NULL CONSTRAINT UQ_nguoi_dung_email UNIQUE,
  ma_khu_vuc NVARCHAR(16) NOT NULL,
  mat_khau_bam NVARCHAR(255) NOT NULL,
  tuy_chon_json NVARCHAR(MAX) NULL,
  token_dat_lai NVARCHAR(64) NULL,
  token_het_han BIGINT NULL,
  token_da_dung BIGINT NULL
);
GO
CREATE UNIQUE INDEX UX_nguoi_dung_token_dat_lai ON dbo.nguoi_dung(token_dat_lai) WHERE token_dat_lai IS NOT NULL;
GO

CREATE TABLE dbo.linh_kien (
  ma_linh_kien NVARCHAR(32) NOT NULL CONSTRAINT PK_linh_kien PRIMARY KEY,
  nhom NVARCHAR(32) NOT NULL,
  ten_linh_kien NVARCHAR(200) NOT NULL,
  gia BIGINT NOT NULL,
  dien_tieu_thu_w INT NULL,
  de_cam_cpu NVARCHAR(16) NULL,
  loai_ram NVARCHAR(16) NULL,
  khuon_dang NVARCHAR(16) NULL,
  chieu_dai_mm INT NULL,
  chieu_dai_gpu_toi_da_mm INT NULL,
  cong_suat_w INT NULL,
  nguon_de_xuat_toi_thieu_w INT NULL,
  tai_lieu_nguon NVARCHAR(500) NULL
);
GO

CREATE TABLE dbo.cau_hinh (
  ma_cau_hinh NVARCHAR(64) NOT NULL CONSTRAINT PK_cau_hinh PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  ten_cau_hinh NVARCHAR(200) NOT NULL,
  ngan_sach BIGINT NOT NULL,
  ma_khu_vuc NVARCHAR(16) NOT NULL,
  linh_kien_json NVARCHAR(MAX) NULL,
  phien_ban INT NOT NULL CONSTRAINT DF_cau_hinh_phien_ban DEFAULT 1,
  trang_thai NVARCHAR(32) NOT NULL CONSTRAINT DF_cau_hinh_trang_thai DEFAULT N'draft',
  cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_cau_hinh_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_cau_hinh_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE
);
GO

CREATE TABLE dbo.canh_bao_gia (
  ma_canh_bao NVARCHAR(64) NOT NULL CONSTRAINT PK_canh_bao_gia PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  ma_linh_kien NVARCHAR(32) NOT NULL,
  gia_muc_tieu BIGINT NOT NULL,
  ma_khu_vuc NVARCHAR(16) NOT NULL,
  CONSTRAINT FK_canh_bao_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE,
  CONSTRAINT FK_canh_bao_linh_kien FOREIGN KEY (ma_linh_kien) REFERENCES dbo.linh_kien(ma_linh_kien)
);
GO

CREATE TABLE dbo.gia_thi_truong (
  ma_khu_vuc NVARCHAR(16) NOT NULL,
  ma_linh_kien NVARCHAR(32) NOT NULL,
  loai_ban_ghi NVARCHAR(16) NOT NULL,
  ngay_chot DATE NOT NULL,
  gia BIGINT NOT NULL,
  gia_truoc BIGINT NULL,
  cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_gia_thi_truong_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_gia_thi_truong PRIMARY KEY (ma_khu_vuc, ma_linh_kien, loai_ban_ghi, ngay_chot),
  CONSTRAINT CK_gia_thi_truong_loai CHECK (loai_ban_ghi IN (N'hien_tai', N'lich_su')),
  CONSTRAINT CK_gia_thi_truong_gia CHECK (gia > 0 AND (gia_truoc IS NULL OR gia_truoc >= 0))
);
GO
CREATE INDEX IX_gia_thi_truong_linh_kien_ngay ON dbo.gia_thi_truong(ma_linh_kien, ma_khu_vuc, loai_ban_ghi, ngay_chot);
GO

CREATE TABLE dbo.hoi_thoai_tin_nhan (
  ma NVARCHAR(64) NOT NULL CONSTRAINT DF_hoi_thoai_ma DEFAULT CONVERT(NVARCHAR(64), NEWID()),
  ma_hoi_thoai NVARCHAR(64) NOT NULL,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  vai_tro NVARCHAR(16) NULL,
  noi_dung NVARCHAR(MAX) NULL,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_hoi_thoai_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_hoi_thoai_tin_nhan PRIMARY KEY (ma),
  CONSTRAINT FK_hoi_thoai_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE,
  CONSTRAINT CK_hoi_thoai_dong CHECK ((vai_tro IS NULL AND noi_dung IS NULL AND ma = ma_hoi_thoai) OR (vai_tro IS NOT NULL AND noi_dung IS NOT NULL AND ma <> ma_hoi_thoai))
);
GO
CREATE INDEX IX_hoi_thoai_nguoi_dung ON dbo.hoi_thoai_tin_nhan(ma_nguoi_dung, ma_hoi_thoai, tao_luc);
GO

CREATE TABLE dbo.ket_qua_quet (
  ma_luot_quet NVARCHAR(64) NOT NULL CONSTRAINT PK_ket_qua_quet PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  trang_thai NVARCHAR(32) NOT NULL,
  ma_linh_kien_nhan_dien NVARCHAR(32) NULL,
  da_xac_nhan BIT NOT NULL,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_ket_qua_quet_tao_luc DEFAULT SYSUTCDATETIME(),
  xac_nhan_luc DATETIME2(3) NULL,
  phan_tich_ai NVARCHAR(MAX) NULL,
  mime_anh NVARCHAR(32) NULL,
  du_lieu_anh NVARCHAR(MAX) NULL,
  ung_vien_json NVARCHAR(MAX) NOT NULL CONSTRAINT DF_ket_qua_quet_ung_vien DEFAULT N'[]',
  CONSTRAINT FK_ket_qua_quet_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE,
  CONSTRAINT FK_ket_qua_quet_linh_kien FOREIGN KEY (ma_linh_kien_nhan_dien) REFERENCES dbo.linh_kien(ma_linh_kien),
  CONSTRAINT CK_ket_qua_quet_ung_vien CHECK (ISJSON(ung_vien_json) = 1)
);
GO
CREATE INDEX IX_ket_qua_quet_nguoi_dung_tao_luc ON dbo.ket_qua_quet(ma_nguoi_dung, tao_luc DESC);
GO

CREATE TABLE dbo.thong_bao (
  ma_thong_bao NVARCHAR(64) NOT NULL CONSTRAINT PK_thong_bao PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  tieu_de NVARCHAR(200) NOT NULL,
  noi_dung NVARCHAR(MAX) NOT NULL,
  da_doc BIT NOT NULL CONSTRAINT DF_thong_bao_da_doc DEFAULT 0,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_thong_bao_tao_luc DEFAULT SYSUTCDATETIME(),
  khoa_nguon NVARCHAR(128) NULL,
  CONSTRAINT FK_thong_bao_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE
);
GO
CREATE UNIQUE INDEX UX_thong_bao_nguon ON dbo.thong_bao(ma_nguoi_dung, khoa_nguon) WHERE khoa_nguon IS NOT NULL;
GO

CREATE TABLE dbo.yeu_cau_ho_tro (
  ma_yeu_cau NVARCHAR(64) NOT NULL CONSTRAINT PK_yeu_cau_ho_tro PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  chu_de NVARCHAR(100) NOT NULL,
  email_lien_he NVARCHAR(255) NOT NULL,
  noi_dung NVARCHAR(MAX) NOT NULL,
  trang_thai NVARCHAR(32) NOT NULL CONSTRAINT DF_yeu_cau_trang_thai DEFAULT N'received',
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_yeu_cau_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_yeu_cau_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE
);
GO

CREATE TABLE dbo.vi_du_tu_van_ai (
  ma NVARCHAR(64) NOT NULL CONSTRAINT PK_vi_du_tu_van_ai PRIMARY KEY,
  chu_de NVARCHAR(64) NOT NULL,
  cau_hoi_mau NVARCHAR(1000) NOT NULL,
  cau_tra_loi_mau NVARCHAR(2000) NOT NULL,
  dang_dung BIT NOT NULL CONSTRAINT DF_vi_du_tu_van_ai_dang_dung DEFAULT 1,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_vi_du_tu_van_ai_tao_luc DEFAULT SYSUTCDATETIME()
);
GO

CREATE TABLE dbo.tham_khao_linh_kien_ai (
  ten_tap_du_lieu NVARCHAR(64) NOT NULL,
  ma NVARCHAR(64) NOT NULL,
  loai_linh_kien NVARCHAR(32) NOT NULL,
  ten_san_pham NVARCHAR(300) NOT NULL,
  thong_so_json NVARCHAR(MAX) NOT NULL,
  nguon_tap NVARCHAR(200) NOT NULL,
  lien_ket_nguon NVARCHAR(1000) NULL,
  ma_commit NVARCHAR(40) NOT NULL,
  ngay_snapshot DATE NOT NULL,
  kiem_chung_luc DATE NULL,
  giay_phep NVARCHAR(32) NOT NULL,
  ma_bam CHAR(64) NOT NULL,
  dang_dung BIT NOT NULL CONSTRAINT DF_tham_khao_ai_dang_dung DEFAULT 1,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_tham_khao_ai_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_tham_khao_linh_kien_ai PRIMARY KEY (ten_tap_du_lieu, ma),
  CONSTRAINT CK_tham_khao_ai_thong_so_json CHECK (ISJSON(thong_so_json) = 1)
);
GO
CREATE INDEX IX_tham_khao_ai_tim_kiem ON dbo.tham_khao_linh_kien_ai(ten_tap_du_lieu, dang_dung, loai_linh_kien, ten_san_pham);
GO

CREATE TABLE dbo.du_lieu_huan_luyen_ai (
  ten_tap_du_lieu NVARCHAR(64) NOT NULL,
  ma NVARCHAR(64) NOT NULL,
  thu_tu INT NOT NULL,
  loai_vi_du NVARCHAR(32) NOT NULL,
  cau_hoi NVARCHAR(MAX) NOT NULL,
  cau_tra_loi NVARCHAR(MAX) NOT NULL,
  nguon_tap NVARCHAR(200) NOT NULL,
  lien_ket_nguon NVARCHAR(1000) NULL,
  nguon_goc_json NVARCHAR(MAX) NOT NULL,
  ma_bam CHAR(64) NOT NULL,
  dang_dung BIT NOT NULL CONSTRAINT DF_huan_luyen_ai_dang_dung DEFAULT 1,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_huan_luyen_ai_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_du_lieu_huan_luyen_ai PRIMARY KEY (ten_tap_du_lieu, ma),
  CONSTRAINT UQ_huan_luyen_ai_thu_tu UNIQUE (ten_tap_du_lieu, thu_tu),
  CONSTRAINT CK_huan_luyen_ai_nguon_goc CHECK (ISJSON(nguon_goc_json) = 1)
);
GO
CREATE INDEX IX_huan_luyen_ai_thu_tu ON dbo.du_lieu_huan_luyen_ai(ten_tap_du_lieu, dang_dung, thu_tu);
GO

CREATE VIEW dbo.users AS
  SELECT ma_nguoi_dung AS id, ten AS name, email, ma_khu_vuc AS areaId,
         mat_khau_bam AS passwordHash, tuy_chon_json AS preferences FROM dbo.nguoi_dung;
GO
CREATE VIEW dbo.areas AS
  SELECT ma_khu_vuc AS id, ten_khu_vuc AS name FROM dbo.khu_vuc;
GO
CREATE VIEW dbo.products AS
  SELECT ma_linh_kien AS id, nhom AS type, ten_linh_kien AS name, gia AS price,
         dien_tieu_thu_w AS power, de_cam_cpu AS socket, loai_ram AS ram, khuon_dang AS form,
         chieu_dai_mm AS length, chieu_dai_gpu_toi_da_mm AS gpuLength, cong_suat_w AS watts,
         nguon_de_xuat_toi_thieu_w AS recommendedPsuW, tai_lieu_nguon AS recommendedPsuSource
  FROM dbo.linh_kien;
GO
CREATE VIEW dbo.builds AS
  SELECT ma_cau_hinh AS id, ma_nguoi_dung AS userId, ten_cau_hinh AS name, ngan_sach AS budget,
         ma_khu_vuc AS areaId, linh_kien_json AS components, phien_ban AS version,
         trang_thai AS status, cap_nhat_luc AS updatedAt FROM dbo.cau_hinh;
GO
CREATE VIEW dbo.alerts AS
  SELECT ma_canh_bao AS id, ma_nguoi_dung AS userId, ma_linh_kien AS productId,
         gia_muc_tieu AS targetPrice, ma_khu_vuc AS areaId FROM dbo.canh_bao_gia;
GO
CREATE VIEW dbo.notifications AS
  SELECT ma_thong_bao AS id, ma_nguoi_dung AS userId, tieu_de AS title, noi_dung AS message,
         da_doc AS [read], tao_luc AS createdAt, khoa_nguon AS sourceKey FROM dbo.thong_bao;
GO
CREATE VIEW dbo.support_requests AS
  SELECT ma_yeu_cau AS id, ma_nguoi_dung AS userId, chu_de AS topic, email_lien_he AS contactEmail,
         noi_dung AS message, trang_thai AS status, tao_luc AS createdAt FROM dbo.yeu_cau_ho_tro;
GO
CREATE VIEW dbo.ai_pc_examples AS
  SELECT ma AS id, chu_de AS topic, cau_hoi_mau AS userPrompt, cau_tra_loi_mau AS assistantResponse,
         dang_dung AS enabled, tao_luc AS createdAt FROM dbo.vi_du_tu_van_ai;
GO
CREATE VIEW dbo.ai_external_parts_reference AS
  SELECT ten_tap_du_lieu AS datasetName, ma AS id, loai_linh_kien AS category,
         ten_san_pham AS name, thong_so_json AS specsJson, nguon_tap AS sourceDataset,
         lien_ket_nguon AS sourceUrl, ma_commit AS sourceCommit, ngay_snapshot AS snapshotDate,
         kiem_chung_luc AS lastVerified, giay_phep AS license, ma_bam AS contentHash,
         dang_dung AS enabled, tao_luc AS createdAt FROM dbo.tham_khao_linh_kien_ai;
GO
CREATE VIEW dbo.ai_training_examples AS
  SELECT ten_tap_du_lieu AS datasetName, ma AS id, thu_tu AS ordinal, loai_vi_du AS category,
         cau_hoi AS userPrompt, cau_tra_loi AS assistantResponse, nguon_tap AS sourceDataset,
         lien_ket_nguon AS sourceUrl, nguon_goc_json AS provenanceJson, ma_bam AS contentHash,
         dang_dung AS enabled, tao_luc AS createdAt FROM dbo.du_lieu_huan_luyen_ai;
GO
CREATE VIEW dbo.market AS
  SELECT ma_khu_vuc AS areaId, ma_linh_kien AS productId, gia AS current_price, gia_truoc AS previous_price
  FROM dbo.gia_thi_truong WHERE loai_ban_ghi = N'hien_tai';
GO
CREATE VIEW dbo.market_history AS
  SELECT ma_khu_vuc AS areaId, ma_linh_kien AS productId, ngay_chot AS snapshotDate, gia AS price,
         cap_nhat_luc AS updatedAt FROM dbo.gia_thi_truong WHERE loai_ban_ghi = N'lich_su';
GO
CREATE VIEW dbo.conversations AS
  SELECT ma AS id, ma_nguoi_dung AS userId FROM dbo.hoi_thoai_tin_nhan
  WHERE ma = ma_hoi_thoai AND vai_tro IS NULL;
GO
CREATE VIEW dbo.messages AS
  SELECT ma_hoi_thoai AS conversationId, vai_tro AS role, noi_dung AS content, tao_luc AS createdAt
  FROM dbo.hoi_thoai_tin_nhan WHERE vai_tro IS NOT NULL;
GO
CREATE VIEW dbo.scans AS
  SELECT ma_luot_quet AS id, ma_nguoi_dung AS userId, trang_thai AS status,
         ma_linh_kien_nhan_dien AS detectedProductId, da_xac_nhan AS confirmedByUser,
         tao_luc AS createdAt, xac_nhan_luc AS confirmedAt, phan_tich_ai AS analysis,
         mime_anh AS imageMimeType, du_lieu_anh AS imageData FROM dbo.ket_qua_quet;
GO
CREATE VIEW dbo.scan_candidates AS
  SELECT q.ma_luot_quet AS scanId, c.ma_linh_kien AS productId, c.mau AS model, c.do_tin_cay AS confidence
  FROM dbo.ket_qua_quet q
  CROSS APPLY OPENJSON(q.ung_vien_json)
    WITH (ma_linh_kien NVARCHAR(32) '$.productId', mau NVARCHAR(200) '$.model', do_tin_cay FLOAT '$.confidence') c;
GO
CREATE VIEW dbo.password_reset_tokens AS
  SELECT token_dat_lai AS tokenHash, ma_nguoi_dung AS userId, token_het_han AS expiresAt,
         token_da_dung AS usedAt FROM dbo.nguoi_dung WHERE token_dat_lai IS NOT NULL;
GO
