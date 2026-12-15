// Cầu nối dữ liệu SQL của backend.
// Data-access layer for the PCBUILD app using relational tables.

const sql = require('mssql');

// Shared connection pool (initialized lazily)
let poolPromise = null;
const PC_AI_EXAMPLES = [
  {
    id: 'scope-pc-only',
    topic: 'scope',
    userPrompt: 'Bạn có thể giúp tôi chọn quà sinh nhật không?',
    assistantResponse: 'Tôi chuyên hỗ trợ cấu hình, linh kiện, nguồn và tương thích PC. Nếu bạn đang chọn linh kiện máy tính, cho tôi biết mục đích và ngân sách nhé.'
  },
  {
    id: 'psu-manufacturer-floor',
    topic: 'power-supply',
    userPrompt: 'Tại sao nguồn 450W có thể chưa đủ dù tổng TDP linh kiện chỉ khoảng 300W?',
    assistantResponse: 'TDP không phải mức tiêu thụ đỉnh của toàn hệ thống. Hãy đối chiếu mức nguồn hệ thống tối thiểu do hãng GPU khuyến nghị trong SQL, cộng dự phòng cho tải biến thiên, rồi so với công suất PSU thực chọn. Nếu SQL thiếu thông số hãng, phải nêu đây chỉ là ước tính.'
  },
  {
    id: 'psu-report-format',
    topic: 'power-supply',
    userPrompt: 'Hãy giải thích kết quả nguồn trong báo cáo tương thích.',
    assistantResponse: 'Nêu riêng tải CPU/GPU ước tính, PSU đang chọn, mức tối thiểu theo hãng GPU nếu có, khoảng dư hoặc thiếu theo watt, và nguồn dữ liệu. Không gọi tải ước tính là công suất PSU khuyến nghị.'
  },
  {
    id: 'compatibility-partial',
    topic: 'compatibility',
    userPrompt: 'Tôi mới chọn CPU và mainboard, còn thiếu các linh kiện khác. Có kiểm tra được không?',
    assistantResponse: 'Có thể kiểm tra các cặp đã chọn, như socket CPU/mainboard. Những tiêu chí cần linh kiện còn thiếu sẽ ghi chưa kiểm tra; không kết luận toàn bộ cấu hình tương thích.'
  },
  {
    id: 'compatibility-evidence',
    topic: 'compatibility',
    userPrompt: 'CPU này có chắc chắn tương thích với mainboard này không?',
    assistantResponse: 'So sánh socket của hai mã sản phẩm trong SQL. Nếu thiếu mã hoặc thiếu socket, nói rõ chưa đủ dữ liệu; không suy đoán chỉ từ tên sản phẩm.'
  },
  {
    id: 'sql-price-only',
    topic: 'catalog-price',
    userPrompt: 'Giá linh kiện này hôm nay bao nhiêu?',
    assistantResponse: 'Chỉ nêu giá SQL hiện tại theo khu vực và thời điểm API trả về. Nếu không có bản ghi giá hoặc lịch sử, nói rõ chưa có dữ liệu thay vì tự ước lượng.'
  },
  {
    id: 'scan-exact-catalog',
    topic: 'product-scan',
    userPrompt: 'Ảnh hộp GPU mờ, bạn có thể đoán model gần giống không?',
    assistantResponse: 'Không tự gán model khi ảnh chưa đủ rõ. Chỉ xác nhận sản phẩm khi khớp một mã trong catalog SQL; nếu chưa chắc, lưu kết quả chưa nhận diện và hỏi người dùng xác nhận.'
  },
  {
    id: 'build-budget',
    topic: 'pc-build',
    userPrompt: 'Tạo PC chơi game trong ngân sách tôi đưa.',
    assistantResponse: 'Chọn mã linh kiện và giá từ SQL, giữ ngân sách, kiểm tra socket, RAM, PSU, chiều dài GPU và form factor. Nếu thiếu dữ liệu hoặc không ghép được cấu hình hợp lệ, nêu giới hạn thay vì bịa linh kiện.'
  }
];

function getPool() {
  if (!poolPromise) {
    const cfg = {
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
      requestTimeout: Number(process.env.MSSQL_REQUEST_TIMEOUT || 10000)
    };
    poolPromise = sql.connect(cfg);
  }
  return poolPromise;
}

async function ensureFeatureSchema() {
  const pool = await getPool();
  await pool.request().query(`
    IF OBJECT_ID(N'dbo.nguoi_dung', N'U') IS NULL
       OR OBJECT_ID(N'dbo.linh_kien', N'U') IS NULL
       OR OBJECT_ID(N'dbo.cau_hinh', N'U') IS NULL
       OR OBJECT_ID(N'dbo.gia_thi_truong', N'U') IS NULL
       OR OBJECT_ID(N'dbo.hoi_thoai_tin_nhan', N'U') IS NULL
       OR OBJECT_ID(N'dbo.ket_qua_quet', N'U') IS NULL
       OR OBJECT_ID(N'dbo.su_kien_nguoi_dung', N'U') IS NULL
       OR OBJECT_ID(N'dbo.du_lieu_ai', N'U') IS NULL
       OR OBJECT_ID(N'dbo.noi_dung', N'U') IS NULL
      THROW 51000, N'Schema PCBuild tiếng Việt chưa được khởi tạo. Hãy chạy hướng dẫn nâng cấp SQL đã xác nhận.', 1;
    IF COL_LENGTH(N'dbo.nguoi_dung', N'vai_tro') IS NULL
       OR COL_LENGTH(N'dbo.nguoi_dung', N'gioi_thieu') IS NULL
       OR COL_LENGTH(N'dbo.cau_hinh', N'chia_se_json') IS NULL
       OR COL_LENGTH(N'dbo.de_nghi', N'tin_nhan_json') IS NULL
       OR COL_LENGTH(N'dbo.bao_cao_noi_dung', N'lich_su_json') IS NULL
       OR COL_LENGTH(N'dbo.hoi_thoai_tin_nhan', N'loai_dong') IS NULL
       OR COL_LENGTH(N'dbo.linh_kien', N'gia_tham_khao_ban_le') IS NULL
       OR COL_LENGTH(N'dbo.linh_kien', N'url_tham_khao_ban_le') IS NULL
       OR COL_LENGTH(N'dbo.linh_kien', N'ngay_kiem_tra_tham_khao_ban_le') IS NULL
       OR COL_LENGTH(N'dbo.linh_kien', N'tinh_trang_tham_khao_ban_le') IS NULL
       OR COL_LENGTH(N'dbo.linh_kien', N'do_khop_tham_khao_ban_le') IS NULL
       OR OBJECT_ID(N'dbo.tin_dang', N'V') IS NULL
       OR OBJECT_ID(N'dbo.anh_tin_dang', N'U') IS NULL
       OR OBJECT_ID(N'dbo.de_nghi', N'U') IS NULL
       OR OBJECT_ID(N'dbo.tin_nhan_trao_doi', N'V') IS NULL
       OR OBJECT_ID(N'dbo.noi_dung_cong_dong', N'V') IS NULL
       OR OBJECT_ID(N'dbo.tuong_tac', N'U') IS NULL
       OR OBJECT_ID(N'dbo.bao_cao_noi_dung', N'U') IS NULL
       OR OBJECT_ID(N'dbo.nhat_ky_dieu_phoi', N'V') IS NULL
       OR OBJECT_ID(N'dbo.chia_se_cau_hinh', N'V') IS NULL
       OR OBJECT_ID(N'dbo.canh_bao_gia', N'V') IS NULL
       OR OBJECT_ID(N'dbo.thong_bao', N'V') IS NULL
       OR OBJECT_ID(N'dbo.yeu_cau_ho_tro', N'V') IS NULL
       OR OBJECT_ID(N'dbo.khu_vuc', N'V') IS NULL
      THROW 51001, N'Thiếu schema PCBuild compact hoặc metadata giá bán lẻ. Hãy chạy migration backend theo hướng dẫn.', 1;
    IF OBJECT_ID(N'dbo.users', N'V') IS NULL OR OBJECT_ID(N'dbo.products', N'V') IS NULL
      THROW 51000, N'Thiếu các view tương thích API trong schema PCBuild.', 1;
  `);
  for (const example of PC_AI_EXAMPLES) {
    await pool.request()
      .input('id', sql.NVarChar(64), example.id)
      .input('topic', sql.NVarChar(64), example.topic)
      .input('userPrompt', sql.NVarChar(1000), example.userPrompt)
      .input('assistantResponse', sql.NVarChar(2000), example.assistantResponse)
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.du_lieu_ai WHERE loai_du_lieu=N'example' AND ma=@id)
              INSERT INTO dbo.du_lieu_ai (loai_du_lieu, ten_tap_du_lieu, ma, chu_de, cau_hoi, cau_tra_loi)
              VALUES (N'example', N'runtime', @id, @topic, @userPrompt, @assistantResponse);`);
  }
  await pool.request().query(`
    UPDATE dbo.products SET recommendedPsuW = 550,
      recommendedPsuSource = N'https://www.asus.com/uk/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g/techspec/'
    WHERE id = N'gpu-4060';
    UPDATE dbo.products SET recommendedPsuW = 450,
      recommendedPsuSource = N'https://www.gigabyte.com/id/Graphics-Card/GV-N4060WF2OC-8GD/sp'
    WHERE id = N'gpu-4060-gigabyte';
    UPDATE dbo.products SET recommendedPsuW = 550,
      recommendedPsuSource = N'https://storage-asset.msi.com/datasheet/vga/global/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC.pdf'
    WHERE id = N'gpu-4060-msi';
    UPDATE dbo.products SET recommendedPsuW = 600,
      recommendedPsuSource = N'https://www.zotac.com/download/mediadrivers/External/GraphicsCard/3060/Brochure/ZT-A30600E-10M-brochure.pdf'
    WHERE id = N'gpu-3060-zotac' AND recommendedPsuW IS NULL;
    UPDATE dbo.products SET recommendedPsuW = 550,
      recommendedPsuSource = N'https://www.msi.com/Graphics-Card/GeForce-RTX-3060-GAMING-X-TRIO-12G/Specification'
    WHERE id = N'gpu-3060-msi' AND recommendedPsuW IS NULL;
    UPDATE dbo.products SET length = 192
    WHERE id = N'gpu-4060-gigabyte';
    UPDATE dbo.products SET recommendedPsuSource = N'https://www.zotac.com/download/mediadrivers/External/GraphicsCard/3060/Brochure/ZT-A30600E2-10M-brochure.pdf'
    WHERE id = N'gpu-3060-zotac';
    UPDATE dbo.products SET name = N'MSI B650M Gaming Plus WiFi'
    WHERE id = N'mb-b650m';
    UPDATE dbo.products SET name = N'NZXT H5 Flow (2022)'
    WHERE id = N'case-h5-flow' AND gpuLength = 365;
  `);
}

// USERS --------------------------------------------------------------

// -----------------------------------------------------------------
// ADDITIONAL FUNCTIONS
// -----------------------------------------------------------------

module.exports = { sql, getPool, ensureFeatureSchema, PC_AI_EXAMPLES };
