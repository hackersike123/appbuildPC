-- Các bảng bổ sung cho Chợ PC và cộng đồng. Chỉ thêm cấu trúc, không sửa dữ liệu hiện có.
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;

  IF COL_LENGTH(N'dbo.nguoi_dung', N'vai_tro') IS NULL
    ALTER TABLE dbo.nguoi_dung ADD vai_tro NVARCHAR(16) NOT NULL
      CONSTRAINT DF_nguoi_dung_vai_tro DEFAULT N'member';
  IF COL_LENGTH(N'dbo.nguoi_dung', N'gioi_thieu') IS NULL
    ALTER TABLE dbo.nguoi_dung ADD gioi_thieu NVARCHAR(500) NOT NULL
      CONSTRAINT DF_nguoi_dung_gioi_thieu DEFAULT N'';
  IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_nguoi_dung_vai_tro')
    EXEC(N'ALTER TABLE dbo.nguoi_dung ADD CONSTRAINT CK_nguoi_dung_vai_tro CHECK (vai_tro IN (N''member'', N''moderator''))');

  IF OBJECT_ID(N'dbo.tin_dang', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.tin_dang (
      ma_tin_dang NVARCHAR(64) NOT NULL CONSTRAINT PK_tin_dang PRIMARY KEY,
      ma_nguoi_dung NVARCHAR(64) NOT NULL,
      ma_linh_kien NVARCHAR(32) NULL,
      ma_khu_vuc NVARCHAR(16) NOT NULL,
      nhom_linh_kien NVARCHAR(24) NOT NULL,
      tieu_de NVARCHAR(160) NOT NULL,
      model NVARCHAR(160) NOT NULL,
      tinh_trang_hang NVARCHAR(12) NOT NULL,
      loai_giao_dich NVARCHAR(12) NOT NULL,
      gia_chao BIGINT NOT NULL CONSTRAINT DF_tin_dang_gia DEFAULT 0,
      mo_ta NVARCHAR(3000) NOT NULL,
      trang_thai NVARCHAR(12) NOT NULL CONSTRAINT DF_tin_dang_trang_thai DEFAULT N'open',
      trang_thai_truoc_khi_an NVARCHAR(12) NULL,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_tin_dang_tao_luc DEFAULT SYSUTCDATETIME(),
      cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_tin_dang_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_tin_dang_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT FK_tin_dang_linh_kien FOREIGN KEY (ma_linh_kien) REFERENCES dbo.linh_kien(ma_linh_kien),
      CONSTRAINT FK_tin_dang_khu_vuc FOREIGN KEY (ma_khu_vuc) REFERENCES dbo.khu_vuc(ma_khu_vuc),
      CONSTRAINT CK_tin_dang_nhom CHECK (nhom_linh_kien IN (N'gpu', N'cpu', N'ram', N'mainboard', N'ssd', N'psu', N'case', N'gear')),
      CONSTRAINT CK_tin_dang_tinh_trang_hang CHECK (tinh_trang_hang IN (N'used', N'new')),
      CONSTRAINT CK_tin_dang_loai_giao_dich CHECK (loai_giao_dich IN (N'sell', N'trade', N'gift')),
      CONSTRAINT CK_tin_dang_trang_thai CHECK (trang_thai IN (N'open', N'closed', N'hidden')),
      CONSTRAINT CK_tin_dang_gia CHECK (gia_chao >= 0 AND (loai_giao_dich <> N'sell' OR gia_chao > 0))
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tin_dang') AND name = N'IX_tin_dang_cong_khai')
    CREATE INDEX IX_tin_dang_cong_khai ON dbo.tin_dang(trang_thai, tao_luc DESC);
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tin_dang') AND name = N'IX_tin_dang_chu_so_huu')
    CREATE INDEX IX_tin_dang_chu_so_huu ON dbo.tin_dang(ma_nguoi_dung, trang_thai, cap_nhat_luc DESC);
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tin_dang') AND name = N'IX_tin_dang_loc')
    CREATE INDEX IX_tin_dang_loc ON dbo.tin_dang(nhom_linh_kien, ma_khu_vuc, trang_thai, gia_chao);

  IF OBJECT_ID(N'dbo.anh_tin_dang', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.anh_tin_dang (
      ma_anh NVARCHAR(64) NOT NULL CONSTRAINT PK_anh_tin_dang PRIMARY KEY,
      ma_tin_dang NVARCHAR(64) NULL,
      ma_nguoi_tai NVARCHAR(64) NOT NULL,
      khoa_luu_tru NVARCHAR(100) NOT NULL CONSTRAINT UQ_anh_tin_dang_khoa UNIQUE,
      mime_type NVARCHAR(32) NOT NULL,
      kich_thuoc INT NOT NULL,
      het_han_luc DATETIME2(3) NULL,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_anh_tin_dang_tao_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_anh_tin_dang_tin FOREIGN KEY (ma_tin_dang) REFERENCES dbo.tin_dang(ma_tin_dang),
      CONSTRAINT FK_anh_tin_dang_nguoi FOREIGN KEY (ma_nguoi_tai) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT CK_anh_tin_dang_kich_thuoc CHECK (kich_thuoc BETWEEN 1 AND 5242880),
      CONSTRAINT CK_anh_tin_dang_mime CHECK (mime_type IN (N'image/jpeg', N'image/png', N'image/webp'))
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.anh_tin_dang') AND name = N'IX_anh_tin_dang_tin')
    CREATE INDEX IX_anh_tin_dang_tin ON dbo.anh_tin_dang(ma_tin_dang, tao_luc);

  IF OBJECT_ID(N'dbo.de_nghi', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.de_nghi (
      ma_de_nghi NVARCHAR(64) NOT NULL CONSTRAINT PK_de_nghi PRIMARY KEY,
      ma_tin_dang NVARCHAR(64) NOT NULL,
      ma_nguoi_gui NVARCHAR(64) NOT NULL,
      loai_de_nghi NVARCHAR(12) NOT NULL,
      gia_de_nghi BIGINT NULL,
      noi_dung_doi NVARCHAR(500) NULL,
      trang_thai NVARCHAR(16) NOT NULL CONSTRAINT DF_de_nghi_trang_thai DEFAULT N'new',
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_de_nghi_tao_luc DEFAULT SYSUTCDATETIME(),
      cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_de_nghi_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_de_nghi_tin FOREIGN KEY (ma_tin_dang) REFERENCES dbo.tin_dang(ma_tin_dang),
      CONSTRAINT FK_de_nghi_nguoi_gui FOREIGN KEY (ma_nguoi_gui) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT CK_de_nghi_loai CHECK (loai_de_nghi IN (N'message', N'buy', N'trade')),
      CONSTRAINT CK_de_nghi_trang_thai CHECK (trang_thai IN (N'new', N'exchanging', N'accepted', N'rejected', N'closed')),
      CONSTRAINT CK_de_nghi_gia CHECK (gia_de_nghi IS NULL OR gia_de_nghi > 0)
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.de_nghi') AND name = N'IX_de_nghi_tin')
    CREATE INDEX IX_de_nghi_tin ON dbo.de_nghi(ma_tin_dang, trang_thai, tao_luc DESC);
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.de_nghi') AND name = N'IX_de_nghi_nguoi_gui')
    CREATE INDEX IX_de_nghi_nguoi_gui ON dbo.de_nghi(ma_nguoi_gui, cap_nhat_luc DESC);

  IF OBJECT_ID(N'dbo.tin_nhan_trao_doi', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.tin_nhan_trao_doi (
      ma_tin_nhan NVARCHAR(64) NOT NULL CONSTRAINT PK_tin_nhan_trao_doi PRIMARY KEY,
      ma_de_nghi NVARCHAR(64) NOT NULL,
      ma_nguoi_gui NVARCHAR(64) NOT NULL,
      noi_dung NVARCHAR(2000) NOT NULL,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_tin_nhan_trao_doi_tao_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_tin_nhan_trao_doi_de_nghi FOREIGN KEY (ma_de_nghi) REFERENCES dbo.de_nghi(ma_de_nghi),
      CONSTRAINT FK_tin_nhan_trao_doi_nguoi FOREIGN KEY (ma_nguoi_gui) REFERENCES dbo.nguoi_dung(ma_nguoi_dung)
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tin_nhan_trao_doi') AND name = N'IX_tin_nhan_trao_doi_de_nghi')
    CREATE INDEX IX_tin_nhan_trao_doi_de_nghi ON dbo.tin_nhan_trao_doi(ma_de_nghi, tao_luc);

  IF OBJECT_ID(N'dbo.noi_dung_cong_dong', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.noi_dung_cong_dong (
      ma_noi_dung NVARCHAR(64) NOT NULL CONSTRAINT PK_noi_dung_cong_dong PRIMARY KEY,
      ma_tac_gia NVARCHAR(64) NOT NULL,
      ma_bai_viet NVARCHAR(64) NULL,
      loai_noi_dung NVARCHAR(12) NOT NULL,
      chu_de NVARCHAR(80) NULL,
      tieu_de NVARCHAR(180) NULL,
      noi_dung NVARCHAR(MAX) NOT NULL,
      an BIT NOT NULL CONSTRAINT DF_noi_dung_cong_dong_an DEFAULT 0,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_noi_dung_cong_dong_tao_luc DEFAULT SYSUTCDATETIME(),
      cap_nhat_luc DATETIME2(3) NOT NULL CONSTRAINT DF_noi_dung_cong_dong_cap_nhat_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_noi_dung_cong_dong_tac_gia FOREIGN KEY (ma_tac_gia) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT FK_noi_dung_cong_dong_bai FOREIGN KEY (ma_bai_viet) REFERENCES dbo.noi_dung_cong_dong(ma_noi_dung),
      CONSTRAINT CK_noi_dung_cong_dong_loai CHECK (
        (loai_noi_dung = N'post' AND ma_bai_viet IS NULL AND tieu_de IS NOT NULL AND chu_de IS NOT NULL)
        OR (loai_noi_dung = N'comment' AND ma_bai_viet IS NOT NULL AND tieu_de IS NULL)
      ),
      CONSTRAINT CK_noi_dung_cong_dong_do_dai CHECK (LEN(noi_dung) BETWEEN 1 AND 5000)
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.noi_dung_cong_dong') AND name = N'IX_noi_dung_cong_dong_cong_khai')
    CREATE INDEX IX_noi_dung_cong_dong_cong_khai ON dbo.noi_dung_cong_dong(loai_noi_dung, an, tao_luc DESC);
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.noi_dung_cong_dong') AND name = N'IX_noi_dung_cong_dong_bai')
    CREATE INDEX IX_noi_dung_cong_dong_bai ON dbo.noi_dung_cong_dong(ma_bai_viet, tao_luc);

  IF OBJECT_ID(N'dbo.tuong_tac', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.tuong_tac (
      ma_tuong_tac NVARCHAR(64) NOT NULL CONSTRAINT PK_tuong_tac PRIMARY KEY,
      ma_nguoi_dung NVARCHAR(64) NOT NULL,
      loai_doi_tuong NVARCHAR(12) NOT NULL,
      ma_doi_tuong NVARCHAR(64) NOT NULL,
      loai_tuong_tac NVARCHAR(16) NOT NULL,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_tuong_tac_tao_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_tuong_tac_nguoi_dung FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT CK_tuong_tac_loai_doi_tuong CHECK (loai_doi_tuong IN (N'listing', N'post')),
      CONSTRAINT CK_tuong_tac_loai_tuong_tac CHECK (
        (loai_doi_tuong = N'listing' AND loai_tuong_tac = N'saved')
        OR (loai_doi_tuong = N'post' AND loai_tuong_tac = N'like')
      )
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tuong_tac') AND name = N'UX_tuong_tac_nguoi_dung')
    CREATE UNIQUE INDEX UX_tuong_tac_nguoi_dung ON dbo.tuong_tac(ma_nguoi_dung, loai_doi_tuong, ma_doi_tuong, loai_tuong_tac);
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tuong_tac') AND name = N'IX_tuong_tac_doi_tuong')
    CREATE INDEX IX_tuong_tac_doi_tuong ON dbo.tuong_tac(loai_doi_tuong, ma_doi_tuong, loai_tuong_tac);

  IF OBJECT_ID(N'dbo.bao_cao_noi_dung', N'U') IS NULL
  BEGIN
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
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_bao_cao_noi_dung_tao_luc DEFAULT SYSUTCDATETIME(),
      xu_ly_luc DATETIME2(3) NULL,
      CONSTRAINT FK_bao_cao_noi_dung_nguoi FOREIGN KEY (ma_nguoi_bao_cao) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT FK_bao_cao_noi_dung_dieu_phoi FOREIGN KEY (ma_dieu_phoi_vien) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT CK_bao_cao_noi_dung_target CHECK (loai_doi_tuong IN (N'listing', N'post')),
      CONSTRAINT CK_bao_cao_noi_dung_status CHECK (trang_thai IN (N'pending', N'resolved')),
      CONSTRAINT CK_bao_cao_noi_dung_action CHECK (hanh_dong IS NULL OR hanh_dong IN (N'hide', N'restore', N'dismiss'))
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.bao_cao_noi_dung') AND name = N'IX_bao_cao_noi_dung_hang_doi')
    CREATE INDEX IX_bao_cao_noi_dung_hang_doi ON dbo.bao_cao_noi_dung(trang_thai, tao_luc DESC);

  IF OBJECT_ID(N'dbo.nhat_ky_dieu_phoi', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.nhat_ky_dieu_phoi (
      ma_nhat_ky NVARCHAR(64) NOT NULL CONSTRAINT PK_nhat_ky_dieu_phoi PRIMARY KEY,
      ma_bao_cao NVARCHAR(64) NOT NULL,
      ma_dieu_phoi_vien NVARCHAR(64) NOT NULL,
      hanh_dong NVARCHAR(12) NOT NULL,
      ly_do NVARCHAR(1500) NOT NULL,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_nhat_ky_dieu_phoi_tao_luc DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_nhat_ky_dieu_phoi_bao_cao FOREIGN KEY (ma_bao_cao) REFERENCES dbo.bao_cao_noi_dung(ma_bao_cao),
      CONSTRAINT FK_nhat_ky_dieu_phoi_nguoi FOREIGN KEY (ma_dieu_phoi_vien) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT CK_nhat_ky_dieu_phoi_hanh_dong CHECK (hanh_dong IN (N'hide', N'restore', N'dismiss'))
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.nhat_ky_dieu_phoi') AND name = N'IX_nhat_ky_dieu_phoi_bao_cao')
    CREATE INDEX IX_nhat_ky_dieu_phoi_bao_cao ON dbo.nhat_ky_dieu_phoi(ma_bao_cao, tao_luc);

  IF OBJECT_ID(N'dbo.chia_se_cau_hinh', N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.chia_se_cau_hinh (
      ma_chia_se NVARCHAR(64) NOT NULL CONSTRAINT PK_chia_se_cau_hinh PRIMARY KEY,
      ma_nguoi_dung NVARCHAR(64) NOT NULL,
      ma_cau_hinh NVARCHAR(64) NOT NULL,
      ma_bam_token CHAR(64) NOT NULL CONSTRAINT UQ_chia_se_cau_hinh_token UNIQUE,
      ban_chup_json NVARCHAR(MAX) NOT NULL,
      tao_luc DATETIME2(3) NOT NULL CONSTRAINT DF_chia_se_cau_hinh_tao_luc DEFAULT SYSUTCDATETIME(),
      het_han_luc DATETIME2(3) NULL,
      thu_hoi_luc DATETIME2(3) NULL,
      CONSTRAINT FK_chia_se_cau_hinh_nguoi FOREIGN KEY (ma_nguoi_dung) REFERENCES dbo.nguoi_dung(ma_nguoi_dung),
      CONSTRAINT FK_chia_se_cau_hinh_build FOREIGN KEY (ma_cau_hinh) REFERENCES dbo.cau_hinh(ma_cau_hinh),
      CONSTRAINT CK_chia_se_cau_hinh_json CHECK (ISJSON(ban_chup_json) = 1)
    );
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.chia_se_cau_hinh') AND name = N'IX_chia_se_cau_hinh_chu_so_huu')
    CREATE INDEX IX_chia_se_cau_hinh_chu_so_huu ON dbo.chia_se_cau_hinh(ma_nguoi_dung, tao_luc DESC);

  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
  ;THROW;
END CATCH;
