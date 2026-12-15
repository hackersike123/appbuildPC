-- Schema PCBuild compact: 13 bang nghiep vu; dbo.sysdiagrams la bang phu SSMS va khong tinh vao inventory.

CREATE TABLE dbo.nguoi_dung (
  ma_nguoi_dung NVARCHAR(64) NOT NULL CONSTRAINT PK_nguoi_dung PRIMARY KEY,
  ten NVARCHAR(100) NOT NULL,
  email NVARCHAR(255) NOT NULL CONSTRAINT UQ_nguoi_dung_email UNIQUE,
  ma_khu_vuc NVARCHAR(16) NOT NULL,
  mat_khau_bam NVARCHAR(255) NOT NULL,
  tuy_chon_json NVARCHAR(MAX) NULL,
  token_dat_lai NVARCHAR(64) NULL,
  token_het_han BIGINT NULL,
  token_da_dung BIGINT NULL,
  vai_tro NVARCHAR(16) NOT NULL CONSTRAINT DF_nguoi_dung_vai_tro DEFAULT N'member',
  gioi_thieu NVARCHAR(500) NOT NULL CONSTRAINT DF_nguoi_dung_gioi_thieu DEFAULT N'',
  CONSTRAINT CK_nguoi_dung_vai_tro CHECK (vai_tro IN (N'member', N'moderator'))
);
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
  tai_lieu_nguon NVARCHAR(500) NULL,
  gia_tham_khao_ban_le BIGINT NULL,
  url_tham_khao_ban_le NVARCHAR(1000) NULL,
  ngay_kiem_tra_tham_khao_ban_le DATE NULL,
  tinh_trang_tham_khao_ban_le NVARCHAR(16) NULL,
  do_khop_tham_khao_ban_le NVARCHAR(24) NULL,
  CONSTRAINT CK_linh_kien_retail_reference_price CHECK (gia_tham_khao_ban_le IS NULL OR gia_tham_khao_ban_le > 0),
  CONSTRAINT CK_linh_kien_retail_reference_availability CHECK (tinh_trang_tham_khao_ban_le IS NULL OR tinh_trang_tham_khao_ban_le IN (N'available', N'contact', N'out_of_stock', N'unknown')),
  CONSTRAINT CK_linh_kien_retail_reference_match CHECK (do_khop_tham_khao_ban_le IS NULL OR do_khop_tham_khao_ban_le IN (N'exact', N'variant_uncertain', N'unverified')),
  CONSTRAINT CK_linh_kien_retail_reference_metadata CHECK (
    (url_tham_khao_ban_le IS NULL AND ngay_kiem_tra_tham_khao_ban_le IS NULL AND tinh_trang_tham_khao_ban_le IS NULL AND do_khop_tham_khao_ban_le IS NULL AND gia_tham_khao_ban_le IS NULL)
    OR (url_tham_khao_ban_le IS NOT NULL AND ngay_kiem_tra_tham_khao_ban_le IS NOT NULL AND tinh_trang_tham_khao_ban_le IS NOT NULL AND do_khop_tham_khao_ban_le IS NOT NULL)
  )
);
GO

CREATE TABLE dbo.cau_hinh (
  ma_cau_hinh NVARCHAR(64) NOT NULL CONSTRAINT PK_cau_hinh PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  ten_cau_hinh NVARCHAR(200) NOT NULL,
  ngan_sach BIGINT NOT NULL,
  ma_khu_vuc NVARCHAR(16) NOT NULL,
  linh_kien_json NVARCHAR(MAX) NULL,
  chia_se_json NVARCHAR(MAX) NOT NULL CONSTRAINT DF_cau_hinh_chia_se DEFAULT N'[]',
  phien_ban INT NOT NULL CONSTRAINT DF_cau_hinh_phien_ban DEFAULT 1,
  trang_thai NVARCHAR(32) NOT NULL CONSTRAINT DF_cau_hinh_trang_thai DEFAULT N'draft',
  cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_cau_hinh_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_cau_hinh_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE,
  CONSTRAINT CK_cau_hinh_chia_se_json CHECK (ISJSON(chia_se_json) = 1)
);
GO

CREATE TABLE dbo.su_kien_nguoi_dung (
  ma_su_kien NVARCHAR(64) NOT NULL CONSTRAINT PK_su_kien_nguoi_dung PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  loai_su_kien NVARCHAR(16) NOT NULL,
  ma_linh_kien NVARCHAR(32) NULL,
  gia_muc_tieu BIGINT NULL,
  ma_khu_vuc NVARCHAR(16) NULL,
  tieu_de NVARCHAR(200) NULL,
  noi_dung NVARCHAR(MAX) NULL,
  da_doc BIT NOT NULL CONSTRAINT DF_su_kien_da_doc DEFAULT 0,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_su_kien_tao_luc DEFAULT SYSUTCDATETIME(),
  khoa_nguon NVARCHAR(128) NULL,
  CONSTRAINT FK_su_kien_nguoi FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE,
  CONSTRAINT FK_su_kien_linh_kien FOREIGN KEY (ma_linh_kien) REFERENCES dbo.linh_kien(ma_linh_kien),
  CONSTRAINT CK_su_kien_loai CHECK (loai_su_kien IN (N'alert', N'notification')),
  CONSTRAINT CK_su_kien_du_lieu CHECK (
    (loai_su_kien = N'alert' AND ma_linh_kien IS NOT NULL AND gia_muc_tieu > 0 AND ma_khu_vuc IS NOT NULL)
    OR (loai_su_kien = N'notification' AND ma_linh_kien IS NULL AND gia_muc_tieu IS NULL AND tieu_de IS NOT NULL AND noi_dung IS NOT NULL)
  )
);
CREATE INDEX IX_su_kien_user_time ON dbo.su_kien_nguoi_dung(ma_nguoi_dung, loai_su_kien, tao_luc DESC);
CREATE UNIQUE INDEX UX_su_kien_notification_source ON dbo.su_kien_nguoi_dung(ma_nguoi_dung, khoa_nguon)
  WHERE loai_su_kien = N'notification' AND khoa_nguon IS NOT NULL;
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
CREATE INDEX IX_gia_thi_truong_linh_kien_ngay ON dbo.gia_thi_truong(ma_linh_kien, ma_khu_vuc, loai_ban_ghi, ngay_chot);
GO

CREATE TABLE dbo.hoi_thoai_tin_nhan (
  ma NVARCHAR(64) NOT NULL CONSTRAINT DF_hoi_thoai_ma DEFAULT CONVERT(NVARCHAR(64), NEWID()),
  ma_hoi_thoai NVARCHAR(64) NOT NULL,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  loai_dong NVARCHAR(16) NOT NULL,
  vai_tro NVARCHAR(16) NULL,
  noi_dung NVARCHAR(MAX) NULL,
  chu_de NVARCHAR(100) NULL,
  email_lien_he NVARCHAR(255) NULL,
  trang_thai NVARCHAR(32) NULL,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_hoi_thoai_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_hoi_thoai_tin_nhan PRIMARY KEY (ma),
  CONSTRAINT FK_hoi_thoai_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung) ON DELETE CASCADE,
  CONSTRAINT CK_hoi_thoai_loai CHECK (loai_dong IN (N'conversation', N'message', N'support')),
  CONSTRAINT CK_hoi_thoai_du_lieu CHECK (
    (loai_dong = N'conversation' AND ma = ma_hoi_thoai AND vai_tro IS NULL AND noi_dung IS NULL)
    OR (loai_dong = N'message' AND ma <> ma_hoi_thoai AND vai_tro IS NOT NULL AND noi_dung IS NOT NULL)
    OR (loai_dong = N'support' AND ma = ma_hoi_thoai AND vai_tro IS NULL AND noi_dung IS NOT NULL AND chu_de IS NOT NULL AND email_lien_he IS NOT NULL)
  )
);
CREATE INDEX IX_hoi_thoai_user ON dbo.hoi_thoai_tin_nhan(ma_nguoi_dung, loai_dong, ma_hoi_thoai, tao_luc);
CREATE INDEX IX_hoi_thoai_messages ON dbo.hoi_thoai_tin_nhan(ma_hoi_thoai, tao_luc, ma) WHERE loai_dong = N'message';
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
CREATE INDEX IX_ket_qua_quet_nguoi_dung_tao_luc ON dbo.ket_qua_quet(ma_nguoi_dung, tao_luc DESC);
GO

CREATE TABLE dbo.du_lieu_ai (
  loai_du_lieu NVARCHAR(16) NOT NULL,
  ten_tap_du_lieu NVARCHAR(64) NOT NULL,
  ma NVARCHAR(64) NOT NULL,
  loai_linh_kien NVARCHAR(32) NULL,
  ten_san_pham NVARCHAR(300) NULL,
  thong_so_json NVARCHAR(MAX) NULL,
  chu_de NVARCHAR(64) NULL,
  cau_hoi NVARCHAR(MAX) NULL,
  cau_tra_loi NVARCHAR(MAX) NULL,
  thu_tu INT NULL,
  nguon_tap NVARCHAR(200) NULL,
  lien_ket_nguon NVARCHAR(1000) NULL,
  ma_commit NVARCHAR(40) NULL,
  ngay_snapshot DATE NULL,
  kiem_chung_luc DATE NULL,
  giay_phep NVARCHAR(32) NULL,
  nguon_goc_json NVARCHAR(MAX) NULL,
  ma_bam CHAR(64) NULL,
  dang_dung BIT NOT NULL CONSTRAINT DF_du_lieu_ai_dang_dung DEFAULT 1,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_du_lieu_ai_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_du_lieu_ai PRIMARY KEY (loai_du_lieu, ten_tap_du_lieu, ma),
  CONSTRAINT CK_du_lieu_ai_loai CHECK (loai_du_lieu IN (N'example', N'reference', N'training')),
  CONSTRAINT CK_du_lieu_ai_json CHECK ((thong_so_json IS NULL OR ISJSON(thong_so_json)=1) AND (nguon_goc_json IS NULL OR ISJSON(nguon_goc_json)=1)),
  CONSTRAINT CK_du_lieu_ai_shape CHECK (
    (loai_du_lieu=N'example' AND chu_de IS NOT NULL AND cau_hoi IS NOT NULL AND cau_tra_loi IS NOT NULL)
    OR (loai_du_lieu=N'reference' AND loai_linh_kien IS NOT NULL AND ten_san_pham IS NOT NULL AND thong_so_json IS NOT NULL AND ma_commit IS NOT NULL AND ngay_snapshot IS NOT NULL AND giay_phep IS NOT NULL AND ma_bam IS NOT NULL)
    OR (loai_du_lieu=N'training' AND chu_de IS NOT NULL AND cau_hoi IS NOT NULL AND cau_tra_loi IS NOT NULL AND thu_tu IS NOT NULL AND nguon_goc_json IS NOT NULL AND ma_bam IS NOT NULL)
  )
);
CREATE INDEX IX_du_lieu_ai_reference ON dbo.du_lieu_ai(ten_tap_du_lieu, dang_dung, loai_linh_kien, ten_san_pham) WHERE loai_du_lieu=N'reference';
CREATE INDEX IX_du_lieu_ai_examples ON dbo.du_lieu_ai(loai_du_lieu, dang_dung, chu_de, ma);
CREATE UNIQUE INDEX UX_du_lieu_ai_training_order ON dbo.du_lieu_ai(ten_tap_du_lieu, thu_tu) WHERE loai_du_lieu=N'training';
GO

CREATE TABLE dbo.noi_dung (
  ma_noi_dung NVARCHAR(64) NOT NULL CONSTRAINT PK_noi_dung PRIMARY KEY,
  ma_tac_gia NVARCHAR(64) NOT NULL,
  loai_noi_dung NVARCHAR(12) NOT NULL,
  ma_noi_dung_cha NVARCHAR(64) NULL,
  ma_khu_vuc NVARCHAR(16) NULL,
  trang_thai NVARCHAR(12) NULL,
  an BIT NOT NULL CONSTRAINT DF_noi_dung_an DEFAULT 0,
  du_lieu_json NVARCHAR(MAX) NOT NULL,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_noi_dung_tao_luc DEFAULT SYSUTCDATETIME(),
  cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_noi_dung_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_noi_dung_tac_gia FOREIGN KEY (ma_tac_gia) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
  CONSTRAINT FK_noi_dung_cha FOREIGN KEY (ma_noi_dung_cha) REFERENCES dbo.noi_dung(ma_noi_dung),
  CONSTRAINT CK_noi_dung_loai CHECK (loai_noi_dung IN (N'listing', N'post', N'comment')),
  CONSTRAINT CK_noi_dung_json CHECK (ISJSON(du_lieu_json)=1),
  CONSTRAINT CK_noi_dung_loai_du_lieu CHECK (
    (loai_noi_dung=N'listing' AND ma_noi_dung_cha IS NULL AND ma_khu_vuc IS NOT NULL AND trang_thai IN (N'open',N'closed',N'hidden'))
    OR (loai_noi_dung=N'post' AND ma_noi_dung_cha IS NULL AND trang_thai IS NULL)
    OR (loai_noi_dung=N'comment' AND ma_noi_dung_cha IS NOT NULL AND trang_thai IS NULL)
  )
);
CREATE INDEX IX_noi_dung_public ON dbo.noi_dung(loai_noi_dung, an, trang_thai, tao_luc DESC);
CREATE INDEX IX_noi_dung_owner ON dbo.noi_dung(ma_tac_gia, loai_noi_dung, cap_nhat_luc DESC);
CREATE INDEX IX_noi_dung_parent ON dbo.noi_dung(ma_noi_dung_cha, tao_luc);
GO

CREATE TABLE dbo.anh_tin_dang (
  ma_anh NVARCHAR(64) NOT NULL CONSTRAINT PK_anh_tin_dang PRIMARY KEY,
  ma_tin_dang NVARCHAR(64) NULL,
  ma_nguoi_tai NVARCHAR(64) NOT NULL,
  khoa_luu_tru NVARCHAR(100) NOT NULL CONSTRAINT UQ_anh_tin_dang_khoa UNIQUE,
  mime_type NVARCHAR(32) NOT NULL,
  kich_thuoc INT NOT NULL,
  het_han_luc DATETIME2(3) NULL,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_anh_tin_dang_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_anh_tin_dang_tin FOREIGN KEY (ma_tin_dang) REFERENCES dbo.noi_dung(ma_noi_dung),
  CONSTRAINT FK_anh_tin_dang_nguoi FOREIGN KEY (ma_nguoi_tai) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
  CONSTRAINT CK_anh_tin_dang_kich_thuoc CHECK (kich_thuoc BETWEEN 1 AND 5242880),
  CONSTRAINT CK_anh_tin_dang_mime CHECK (mime_type IN (N'image/jpeg', N'image/png', N'image/webp'))
);
CREATE INDEX IX_anh_tin_dang_tin ON dbo.anh_tin_dang(ma_tin_dang, tao_luc);
GO

CREATE TABLE dbo.de_nghi (
  ma_de_nghi NVARCHAR(64) NOT NULL CONSTRAINT PK_de_nghi PRIMARY KEY,
  ma_tin_dang NVARCHAR(64) NOT NULL,
  ma_nguoi_gui NVARCHAR(64) NOT NULL,
  loai_de_nghi NVARCHAR(12) NOT NULL,
  gia_de_nghi BIGINT NULL,
  noi_dung_doi NVARCHAR(500) NULL,
  tin_nhan_json NVARCHAR(MAX) NOT NULL CONSTRAINT DF_de_nghi_tin_nhan DEFAULT N'[]',
  trang_thai NVARCHAR(16) NOT NULL CONSTRAINT DF_de_nghi_trang_thai DEFAULT N'new',
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_de_nghi_tao_luc DEFAULT SYSUTCDATETIME(),
  cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_de_nghi_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_de_nghi_tin FOREIGN KEY (ma_tin_dang) REFERENCES dbo.noi_dung(ma_noi_dung),
  CONSTRAINT FK_de_nghi_nguoi_gui FOREIGN KEY (ma_nguoi_gui) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
  CONSTRAINT CK_de_nghi_loai CHECK (loai_de_nghi IN (N'message', N'buy', N'trade')),
  CONSTRAINT CK_de_nghi_trang_thai CHECK (trang_thai IN (N'new', N'exchanging', N'accepted', N'rejected', N'closed')),
  CONSTRAINT CK_de_nghi_gia CHECK (gia_de_nghi IS NULL OR gia_de_nghi > 0),
  CONSTRAINT CK_de_nghi_tin_nhan_json CHECK (ISJSON(tin_nhan_json)=1)
);
CREATE INDEX IX_de_nghi_tin ON dbo.de_nghi(ma_tin_dang, trang_thai, tao_luc DESC);
CREATE INDEX IX_de_nghi_nguoi_gui ON dbo.de_nghi(ma_nguoi_gui, cap_nhat_luc DESC);
GO

CREATE TABLE dbo.tuong_tac (
  ma_tuong_tac NVARCHAR(64) NOT NULL CONSTRAINT PK_tuong_tac PRIMARY KEY,
  ma_nguoi_dung NVARCHAR(64) NOT NULL,
  loai_doi_tuong NVARCHAR(12) NOT NULL,
  ma_doi_tuong NVARCHAR(64) NOT NULL,
  loai_tuong_tac NVARCHAR(16) NOT NULL,
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_tuong_tac_tao_luc DEFAULT SYSUTCDATETIME(),
  CONSTRAINT FK_tuong_tac_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
  CONSTRAINT CK_tuong_tac_loai_doi_tuong CHECK (loai_doi_tuong IN (N'listing', N'post')),
  CONSTRAINT CK_tuong_tac_loai_tuong_tac CHECK ((loai_doi_tuong=N'listing' AND loai_tuong_tac=N'saved') OR (loai_doi_tuong=N'post' AND loai_tuong_tac=N'like'))
);
CREATE UNIQUE INDEX UX_tuong_tac_nguoi_dung ON dbo.tuong_tac(ma_nguoi_dung, loai_doi_tuong, ma_doi_tuong, loai_tuong_tac);
CREATE INDEX IX_tuong_tac_doi_tuong ON dbo.tuong_tac(loai_doi_tuong, ma_doi_tuong, loai_tuong_tac);
GO

CREATE TABLE dbo.bao_cao_noi_dung (
  ma_bao_cao NVARCHAR(64) NOT NULL CONSTRAINT PK_bao_cao_noi_dung PRIMARY KEY,
  ma_nguoi_bao_cao NVARCHAR(64) NOT NULL,
  loai_doi_tuong NVARCHAR(12) NOT NULL,
  ma_doi_tuong NVARCHAR(64) NOT NULL,
  tieu_de_chup NVARCHAR(180) NOT NULL,
  ly_do NVARCHAR(120) NOT NULL,
  chi_tiet NVARCHAR(1500) NOT NULL,
  trang_thai NVARCHAR(12) NOT NULL CONSTRAINT DF_bao_cao_noi_dung_trang_thai DEFAULT N'pending',
  hanh_dong NVARCHAR(12) NULL,
  ly_do_xu_ly NVARCHAR(1500) NULL,
  ma_dieu_phoi_vien NVARCHAR(64) NULL,
  lich_su_json NVARCHAR(MAX) NOT NULL CONSTRAINT DF_bao_cao_lich_su DEFAULT N'[]',
  tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_bao_cao_noi_dung_tao_luc DEFAULT SYSUTCDATETIME(),
  xu_ly_luc DATETIME2(3) NULL,
  CONSTRAINT FK_bao_cao_noi_dung_nguoi FOREIGN KEY (ma_nguoi_bao_cao) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
  CONSTRAINT FK_bao_cao_noi_dung_dieu_phoi FOREIGN KEY (ma_dieu_phoi_vien) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
  CONSTRAINT CK_bao_cao_noi_dung_target CHECK (loai_doi_tuong IN (N'listing', N'post')),
  CONSTRAINT CK_bao_cao_noi_dung_status CHECK (trang_thai IN (N'pending', N'resolved')),
  CONSTRAINT CK_bao_cao_noi_dung_action CHECK (hanh_dong IS NULL OR hanh_dong IN (N'hide', N'restore', N'dismiss')),
  CONSTRAINT CK_bao_cao_lich_su_json CHECK (ISJSON(lich_su_json)=1)
);
CREATE INDEX IX_bao_cao_noi_dung_hang_doi ON dbo.bao_cao_noi_dung(trang_thai, tao_luc DESC);
GO

CREATE VIEW dbo.khu_vuc AS
  SELECT ma_khu_vuc, ten_khu_vuc FROM (VALUES
    (N'hcm',N'TP. Hồ Chí Minh'),(N'hanoi',N'Hà Nội'),(N'danang',N'Đà Nẵng')
  ) AS areas(ma_khu_vuc,ten_khu_vuc);
GO
CREATE VIEW dbo.users AS SELECT ma_nguoi_dung AS id,ten AS name,email,ma_khu_vuc AS areaId,mat_khau_bam AS passwordHash,tuy_chon_json AS preferences FROM dbo.nguoi_dung;
GO
CREATE VIEW dbo.areas AS SELECT ma_khu_vuc AS id,ten_khu_vuc AS name FROM dbo.khu_vuc;
GO
CREATE VIEW dbo.products AS SELECT ma_linh_kien AS id,nhom AS type,ten_linh_kien AS name,gia AS price,dien_tieu_thu_w AS power,de_cam_cpu AS socket,loai_ram AS ram,khuon_dang AS form,chieu_dai_mm AS length,chieu_dai_gpu_toi_da_mm AS gpuLength,cong_suat_w AS watts,nguon_de_xuat_toi_thieu_w AS recommendedPsuW,tai_lieu_nguon AS recommendedPsuSource,gia_tham_khao_ban_le AS retailReferencePrice,url_tham_khao_ban_le AS retailReferenceUrl,ngay_kiem_tra_tham_khao_ban_le AS retailReferenceCheckedOn,tinh_trang_tham_khao_ban_le AS retailReferenceAvailability,do_khop_tham_khao_ban_le AS retailReferenceMatch FROM dbo.linh_kien;
GO
CREATE VIEW dbo.builds AS SELECT ma_cau_hinh AS id,ma_nguoi_dung AS userId,ten_cau_hinh AS name,ngan_sach AS budget,ma_khu_vuc AS areaId,linh_kien_json AS components,phien_ban AS version,trang_thai AS status,cap_nhat_luc AS updatedAt FROM dbo.cau_hinh;
GO
CREATE VIEW dbo.alerts AS SELECT ma_su_kien AS id,ma_nguoi_dung AS userId,ma_linh_kien AS productId,gia_muc_tieu AS targetPrice,ma_khu_vuc AS areaId FROM dbo.su_kien_nguoi_dung WHERE loai_su_kien=N'alert';
GO
CREATE VIEW dbo.canh_bao_gia AS SELECT ma_su_kien AS ma_canh_bao,ma_nguoi_dung,ma_linh_kien,gia_muc_tieu,ma_khu_vuc FROM dbo.su_kien_nguoi_dung WHERE loai_su_kien=N'alert';
GO
CREATE VIEW dbo.notifications AS SELECT ma_su_kien AS id,ma_nguoi_dung AS userId,tieu_de AS title,noi_dung AS message,da_doc AS [read],tao_luc AS createdAt,khoa_nguon AS sourceKey FROM dbo.su_kien_nguoi_dung WHERE loai_su_kien=N'notification';
GO
CREATE VIEW dbo.thong_bao AS SELECT ma_su_kien AS ma_thong_bao,ma_nguoi_dung,tieu_de AS tieu_de,noi_dung,da_doc,tao_luc,khoa_nguon FROM dbo.su_kien_nguoi_dung WHERE loai_su_kien=N'notification';
GO
CREATE VIEW dbo.support_requests AS SELECT ma AS id,ma_nguoi_dung AS userId,chu_de AS topic,email_lien_he AS contactEmail,noi_dung AS message,trang_thai AS status,tao_luc AS createdAt FROM dbo.hoi_thoai_tin_nhan WHERE loai_dong=N'support';
GO
CREATE VIEW dbo.yeu_cau_ho_tro AS SELECT ma AS ma_yeu_cau,ma_nguoi_dung,chu_de,email_lien_he,noi_dung,trang_thai,tao_luc FROM dbo.hoi_thoai_tin_nhan WHERE loai_dong=N'support';
GO
CREATE VIEW dbo.ai_pc_examples AS SELECT ma AS id,chu_de AS topic,cau_hoi AS userPrompt,cau_tra_loi AS assistantResponse,dang_dung AS enabled,tao_luc AS createdAt FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'example';
GO
CREATE VIEW dbo.ai_external_parts_reference AS SELECT ten_tap_du_lieu AS datasetName,ma AS id,loai_linh_kien AS category,ten_san_pham AS name,thong_so_json AS specsJson,nguon_tap AS sourceDataset,lien_ket_nguon AS sourceUrl,ma_commit AS sourceCommit,ngay_snapshot AS snapshotDate,kiem_chung_luc AS lastVerified,giay_phep AS license,ma_bam AS contentHash,dang_dung AS enabled,tao_luc AS createdAt FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'reference';
GO
CREATE VIEW dbo.ai_training_examples AS SELECT ten_tap_du_lieu AS datasetName,ma AS id,thu_tu AS ordinal,chu_de AS category,cau_hoi AS userPrompt,cau_tra_loi AS assistantResponse,nguon_tap AS sourceDataset,lien_ket_nguon AS sourceUrl,nguon_goc_json AS provenanceJson,ma_bam AS contentHash,dang_dung AS enabled,tao_luc AS createdAt FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'training';
GO
CREATE VIEW dbo.market AS SELECT ma_khu_vuc AS areaId,ma_linh_kien AS productId,gia AS current_price,gia_truoc AS previous_price FROM dbo.gia_thi_truong WHERE loai_ban_ghi=N'hien_tai';
GO
CREATE VIEW dbo.market_history AS SELECT ma_khu_vuc AS areaId,ma_linh_kien AS productId,ngay_chot AS snapshotDate,gia AS price,cap_nhat_luc AS updatedAt FROM dbo.gia_thi_truong WHERE loai_ban_ghi=N'lich_su';
GO
CREATE VIEW dbo.conversations AS SELECT ma AS id,ma_nguoi_dung AS userId FROM dbo.hoi_thoai_tin_nhan WHERE loai_dong=N'conversation';
GO
CREATE VIEW dbo.messages AS SELECT ma_hoi_thoai AS conversationId,vai_tro AS role,noi_dung AS content,tao_luc AS createdAt FROM dbo.hoi_thoai_tin_nhan WHERE loai_dong=N'message';
GO
CREATE VIEW dbo.scans AS SELECT ma_luot_quet AS id,ma_nguoi_dung AS userId,trang_thai AS status,ma_linh_kien_nhan_dien AS detectedProductId,da_xac_nhan AS confirmedByUser,tao_luc AS createdAt,xac_nhan_luc AS confirmedAt,phan_tich_ai AS analysis,mime_anh AS imageMimeType,du_lieu_anh AS imageData FROM dbo.ket_qua_quet;
GO
CREATE VIEW dbo.scan_candidates AS SELECT q.ma_luot_quet AS scanId,c.ma_linh_kien AS productId,c.mau AS model,c.do_tin_cay AS confidence FROM dbo.ket_qua_quet q CROSS APPLY OPENJSON(q.ung_vien_json) WITH (ma_linh_kien NVARCHAR(32) '$.productId',mau NVARCHAR(200) '$.model',do_tin_cay FLOAT '$.confidence') c;
GO
CREATE VIEW dbo.password_reset_tokens AS SELECT token_dat_lai AS tokenHash,ma_nguoi_dung AS userId,token_het_han AS expiresAt,token_da_dung AS usedAt FROM dbo.nguoi_dung WHERE token_dat_lai IS NOT NULL;
GO

CREATE VIEW dbo.tin_dang AS
SELECT ma_noi_dung AS ma_tin_dang,ma_tac_gia AS ma_nguoi_dung,
  JSON_VALUE(du_lieu_json,'$.catalog') AS ma_linh_kien,ma_khu_vuc,
  JSON_VALUE(du_lieu_json,'$.category') AS nhom_linh_kien,
  JSON_VALUE(du_lieu_json,'$.title') AS tieu_de,JSON_VALUE(du_lieu_json,'$.model') AS model,
  JSON_VALUE(du_lieu_json,'$.condition') AS tinh_trang_hang,
  JSON_VALUE(du_lieu_json,'$.trade') AS loai_giao_dich,
  TRY_CONVERT(BIGINT,JSON_VALUE(du_lieu_json,'$.price')) AS gia_chao,
  JSON_VALUE(du_lieu_json,'$.description') AS mo_ta,
  trang_thai,JSON_VALUE(du_lieu_json,'$.moderationPreviousStatus') AS trang_thai_truoc_khi_an,
  tao_luc,cap_nhat_luc
FROM dbo.noi_dung WHERE loai_noi_dung=N'listing';
GO
CREATE VIEW dbo.noi_dung_cong_dong AS
SELECT ma_noi_dung,ma_tac_gia,ma_noi_dung_cha AS ma_bai_viet,loai_noi_dung,
  content.topic AS chu_de,content.title AS tieu_de,
  content.body AS noi_dung,an,tao_luc,cap_nhat_luc
FROM dbo.noi_dung
OUTER APPLY OPENJSON(du_lieu_json) WITH (
  topic NVARCHAR(80) '$.topic', title NVARCHAR(180) '$.title', body NVARCHAR(MAX) '$.body'
) AS content
WHERE loai_noi_dung IN (N'post',N'comment');
GO
CREATE VIEW dbo.de_nghi_tin_nhan AS
SELECT d.ma_de_nghi AS ma_de_nghi,
       JSON_VALUE(m.value,'$.id') AS ma_tin_nhan,
       JSON_VALUE(m.value,'$.senderId') AS ma_nguoi_gui,
       JSON_VALUE(m.value,'$.text') AS noi_dung,
       TRY_CONVERT(DATETIME2(3),JSON_VALUE(m.value,'$.createdAt')) AS tao_luc
FROM dbo.de_nghi d CROSS APPLY OPENJSON(d.tin_nhan_json) m;
GO
CREATE VIEW dbo.tin_nhan_trao_doi AS SELECT ma_tin_nhan,ma_de_nghi,ma_nguoi_gui,noi_dung,tao_luc FROM dbo.de_nghi_tin_nhan;
GO
CREATE VIEW dbo.nhat_ky_dieu_phoi AS
SELECT JSON_VALUE(h.value,'$.id') AS ma_nhat_ky,d.ma_bao_cao,
       JSON_VALUE(h.value,'$.moderatorId') AS ma_dieu_phoi_vien,
       JSON_VALUE(h.value,'$.action') AS hanh_dong,
       JSON_VALUE(h.value,'$.reason') AS ly_do,
       TRY_CONVERT(DATETIME2(3),JSON_VALUE(h.value,'$.createdAt')) AS tao_luc
FROM dbo.bao_cao_noi_dung d CROSS APPLY OPENJSON(d.lich_su_json) h;
GO
CREATE VIEW dbo.chia_se_cau_hinh AS
SELECT JSON_VALUE(s.value,'$.id') AS ma_chia_se,
       c.ma_nguoi_dung, c.ma_cau_hinh,
       JSON_VALUE(s.value,'$.tokenHash') AS ma_bam_token,
       JSON_QUERY(s.value,'$.snapshot') AS ban_chup_json,
       TRY_CONVERT(DATETIME2(3),JSON_VALUE(s.value,'$.createdAt')) AS tao_luc,
       TRY_CONVERT(DATETIME2(3),JSON_VALUE(s.value,'$.expiresAt')) AS het_han_luc,
       TRY_CONVERT(DATETIME2(3),JSON_VALUE(s.value,'$.revokedAt')) AS thu_hoi_luc
FROM dbo.cau_hinh c CROSS APPLY OPENJSON(c.chia_se_json) s;
GO
CREATE VIEW dbo.vi_du_tu_van_ai AS SELECT ma,chu_de,cau_hoi AS cau_hoi_mau,cau_tra_loi AS cau_tra_loi_mau,dang_dung,tao_luc FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'example';
GO
CREATE VIEW dbo.tham_khao_linh_kien_ai AS SELECT ten_tap_du_lieu,ma,loai_linh_kien,ten_san_pham,thong_so_json,nguon_tap,lien_ket_nguon,ma_commit,ngay_snapshot,kiem_chung_luc,giay_phep,ma_bam,dang_dung,tao_luc FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'reference';
GO
CREATE VIEW dbo.du_lieu_huan_luyen_ai AS SELECT ten_tap_du_lieu,ma,thu_tu,chu_de AS loai_vi_du,cau_hoi,cau_tra_loi,nguon_tap,lien_ket_nguon,nguon_goc_json,ma_bam,dang_dung,tao_luc FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'training';
GO
