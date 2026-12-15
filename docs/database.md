# Cơ sở dữ liệu PCBuild

## Kiến trúc

Flutter Web/Android và website Chợ PC gọi REST API Node.js. Backend Node.js
truy cập SQL Server và LM Studio; client không kết nối trực tiếp tới hai dịch
vụ này.

```text
Flutter Web / Android ─┐
                       ├── REST + JWT ──> Node.js API ──> SQL Server
React Chợ PC ──────────┘                     └──────────> LM Studio
```

SQL Server là nguồn chuẩn cho tài khoản, catalog, giá, cấu hình PC, tương thích,
lịch sử quét và dữ liệu Chợ PC. Schema runtime hiện có **13 bảng nghiệp vụ**. Các
view tiếng Anh và một số view tiếng Việt giữ hợp đồng truy vấn cũ cho API; view
chỉ đọc dữ liệu từ bảng gốc và không lưu thêm bản sao.

Database `PCBuildLocal` đã gỡ nhóm hỗ trợ sơ đồ do SSMS tạo: bảng
`dbo.sysdiagrams` rỗng, bảy thủ tục và một hàm. Nhóm này không có dữ liệu và
backend không gọi tới. Nếu bật Database Diagrams trong SSMS, SSMS có thể tạo
lại các object này; bộ kiểm kê vẫn bỏ qua `sysdiagrams`.

## Sơ đồ 13 bảng vật lý

Sơ đồ thể hiện bảng thật và các khóa ngoại SQL. Khu vực là view ba dòng cố định;
giá thị trường, dữ liệu AI và các mã mục tiêu đa hình được liên kết logic ở tầng
ứng dụng nên không có khóa ngoại SQL.

```mermaid
erDiagram
  NGUOI_DUNG {
    string ma_nguoi_dung PK
    string email UK
    string ma_khu_vuc
    string tuy_chon_json
  }
  LINH_KIEN {
    string ma_linh_kien PK
    string nhom
    string ten_linh_kien
    bigint gia
  }
  CAU_HINH {
    string ma_cau_hinh PK
    string ma_nguoi_dung FK
    string linh_kien_json
    string chia_se_json
  }
  SU_KIEN_NGUOI_DUNG {
    string ma_su_kien PK
    string ma_nguoi_dung FK
    string loai_su_kien
    string ma_linh_kien FK
  }
  GIA_THI_TRUONG {
    string ma_khu_vuc PK
    string ma_linh_kien PK
    string loai_ban_ghi PK
    date ngay_chot PK
  }
  HOI_THOAI_TIN_NHAN {
    string ma PK
    string ma_hoi_thoai
    string ma_nguoi_dung FK
    string loai_dong
  }
  KET_QUA_QUET {
    string ma_luot_quet PK
    string ma_nguoi_dung FK
    string ma_linh_kien_nhan_dien FK
    string ung_vien_json
  }
  DU_LIEU_AI {
    string loai_du_lieu PK
    string ten_tap_du_lieu PK
    string ma PK
    string du_lieu_tuong_ung
  }
  NOI_DUNG {
    string ma_noi_dung PK
    string ma_tac_gia FK
    string loai_noi_dung
    string ma_noi_dung_cha FK
    string du_lieu_json
  }
  ANH_TIN_DANG {
    string ma_anh PK
    string ma_tin_dang FK
    string ma_nguoi_tai FK
  }
  DE_NGHI {
    string ma_de_nghi PK
    string ma_tin_dang FK
    string ma_nguoi_gui FK
    string tin_nhan_json
  }
  TUONG_TAC {
    string ma_tuong_tac PK
    string ma_nguoi_dung FK
    string ma_doi_tuong
  }
  BAO_CAO_NOI_DUNG {
    string ma_bao_cao PK
    string ma_nguoi_bao_cao FK
    string ma_dieu_phoi_vien FK
    string lich_su_json
  }

  NGUOI_DUNG ||--o{ CAU_HINH : so_huu
  NGUOI_DUNG ||--o{ SU_KIEN_NGUOI_DUNG : nhan
  LINH_KIEN o|--o{ SU_KIEN_NGUOI_DUNG : duoc_theo_doi
  NGUOI_DUNG ||--o{ HOI_THOAI_TIN_NHAN : tao
  NGUOI_DUNG ||--o{ KET_QUA_QUET : quet
  LINH_KIEN o|--o{ KET_QUA_QUET : nhan_dien
  NGUOI_DUNG ||--o{ NOI_DUNG : viet
  NOI_DUNG o|--o{ NOI_DUNG : co_binh_luan
  NGUOI_DUNG ||--o{ ANH_TIN_DANG : tai_len
  NOI_DUNG o|--o{ ANH_TIN_DANG : co_anh
  NOI_DUNG ||--o{ DE_NGHI : nhan_de_nghi
  NGUOI_DUNG ||--o{ DE_NGHI : gui
  NGUOI_DUNG ||--o{ TUONG_TAC : tao
  NGUOI_DUNG ||--o{ BAO_CAO_NOI_DUNG : bao_cao
  NGUOI_DUNG o|--o{ BAO_CAO_NOI_DUNG : dieu_phoi
```

## Danh sách bảng và cách gộp

| Bảng vật lý | Nội dung |
|---|---|
| `nguoi_dung` | Tài khoản, tùy chọn, vai trò, hồ sơ và token đặt lại mật khẩu |
| `linh_kien` | Catalog linh kiện PC |
| `cau_hinh` | Build PC; dữ liệu chia sẻ được lưu trong `chia_se_json` |
| `su_kien_nguoi_dung` | Cảnh báo giá và thông báo, phân loại bằng `loai_su_kien` |
| `gia_thi_truong` | Giá hiện tại và ảnh chụp giá lịch sử |
| `hoi_thoai_tin_nhan` | Dòng hội thoại, tin nhắn và yêu cầu hỗ trợ, phân loại bằng `loai_dong` |
| `ket_qua_quet` | Kết quả nhận diện, ảnh đầu vào và các ứng viên JSON |
| `du_lieu_ai` | Ví dụ hướng dẫn, tham khảo linh kiện và mẫu train, phân loại bằng `loai_du_lieu` |
| `noi_dung` | Tin đăng Chợ PC, bài cộng đồng và bình luận, phân loại bằng `loai_noi_dung` |
| `anh_tin_dang` | Ảnh tải lên; giữ riêng để quản lý khóa lưu trữ và hạn dùng |
| `de_nghi` | Đề nghị mua/trao đổi và lịch sử tin nhắn JSON |
| `tuong_tac` | Lưu tin và thích bài; mã đích đa hình do ứng dụng kiểm tra |
| `bao_cao_noi_dung` | Báo cáo và lịch sử điều phối JSON |

Các bảng được gộp theo vòng đời và hình dạng dữ liệu. Trường JSON có ràng buộc
`ISJSON`; mỗi dòng vẫn mang ID và loại bản ghi để phân biệt đúng loại. Ảnh tin
đăng vẫn là bảng riêng vì cần quản lý quyền tải lên, khóa file, MIME, kích cỡ
và thời hạn độc lập. Khu vực (`hcm`, `hanoi`, `danang`) được biểu diễn bằng view
`dbo.khu_vuc`, không cần một bảng cho ba giá trị tĩnh.

Giá không có FK tới catalog/khu vực để giữ tính tương thích với các nguồn dữ
liệu hiện tại; API kiểm tra mã sản phẩm và khu vực trước khi ghi. Tương tác và
báo cáo trỏ tới `listing` hoặc `post`, nên đích cũng là liên kết đa hình ở tầng
ứng dụng.

## View tương thích

Schema tạo 30 view, trong đó có `products`, `builds`, `market`, `market_history`,
`users`, `areas`, `alerts`, `notifications`, `conversations`, `messages`,
`support_requests`, `scans`, `scan_candidates`, ba view AI và các view tiếng
Việt marketplace cũ. Chúng ánh xạ hợp đồng API cũ sang 13 bảng mới. Thay đổi
cấu trúc vật lý phải cập nhật view và kiểm thử API cùng lúc.

## Database demo

Database `PCBuildLocal` đã được chuyển từ 22 bảng sang 13 bảng vật lý. Bản backup
SQL Server checksum được giữ ngoài Git. Backup compact ban đầu và backup trước
kiểm toán đều qua `RESTORE VERIFYONLY ... WITH CHECKSUM`; sau đó đã tạo backup
mới của dữ liệu đã chỉnh sửa và kiểm tra lại checksum. Quyền
`CREATE ANY DATABASE` chỉ được cấp tạm cho lần kiểm tra rồi thu hồi; tài khoản
ứng dụng không giữ quyền tạo/khôi phục database. Các bảng
`pcbuild_precompact_*` đã được dọn sau khi đối chiếu ánh xạ.

| Dữ liệu | Hàng | Ghi chú |
|---|---:|---|
| Tài khoản | 27 | Có 3 fixture demo với email `.invalid`; không liệt kê dữ liệu cá nhân |
| Catalog | 17 | 8 nhóm linh kiện runtime |
| Build | 16 | Bao gồm 1 build chia sẻ mẫu |
| Sự kiện người dùng | 18 | 2 cảnh báo giá và 16 thông báo |
| Giá thị trường | 0 | Đã xóa 51 giá và 85 ảnh chụp không có nguồn xác minh; app dùng giá catalog có nhãn ước tính |
| Hội thoại/tin nhắn/hỗ trợ | 66 | 58 dòng hội thoại, 6 tin nhắn, 2 yêu cầu hỗ trợ |
| Kết quả quét | 2 | Có 6 ứng viên nhận diện |
| Dữ liệu AI | 8 | 8 ví dụ hướng dẫn runtime đã duyệt; corpus tham khảo và SFT được giữ ở tệp offline, không lưu trùng trong SQL |
| Nội dung Chợ PC/cộng đồng | 9 | 4 tin đăng, 3 bài viết và 2 bình luận |
| Ảnh tin đăng | 4 | Fixture dùng ảnh minh họa có sẵn |
| Đề nghị | 1 | Có 2 tin nhắn trong JSON |
| Tương tác | 4 | Lượt lưu tin và thích bài demo |
| Báo cáo nội dung | 2 | 1 báo cáo chờ; 1 đã xử lý có lịch sử JSON |

Kiểm kê đầy đủ, phương pháp kiểm hash corpus, kiểm tra nguồn hãng và các sửa
đã áp dụng được ghi trong [báo cáo kiểm toán dữ liệu](./kiem-toan-du-lieu.md).

Trước lần giới hạn ngày 15/12/2026, bảng AI có 47.533 dòng. Lần dọn tiếp theo
đã xóa 7.992 bản tham khảo lịch sử và 2.000 mẫu SFT khỏi database runtime vì
không dùng trong luồng app và chưa đủ căn cứ xác minh từng SKU ngoài đời. Tệp
nguồn cùng manifest vẫn được giữ nguyên cục bộ để kiểm hash/huấn luyện ngoại
luồng; chỉ 8 ví dụ runtime đã duyệt còn trong SQL.

Fixture có ID `pcbuild-demo-*`, tiêu đề `[DEMO]`, và email miền `.invalid`. Nó
không dùng tài khoản thật. Mật khẩu tạo ngẫu nhiên chỉ lưu cục bộ trong
`build/pcbuild-demo/demo-accounts.credentials`, file này bị Git bỏ qua.

Nạp lại fixture an toàn và lặp lại được trên database demo:

```powershell
cd backend
npm run seed:demo-data -- --target=PCBuildLocal --apply
```

Lệnh chỉ chấp nhận đúng database `PCBuildLocal`, từ chối `NODE_ENV=production`
và không tạo schema. Không chạy trên database có dữ liệu thật.

## Migration và kiểm thử

`backend/migrate_compact_schema.js` yêu cầu target tường minh và có ba chế độ:

```powershell
cd backend
npm run migrate:compact-schema -- --target=PCBuildLocal --dry-run
npm run migrate:compact-schema -- --target=PCBuildLocal --apply
# Chỉ sau khi API và kiểm thử đã qua:
npm run migrate:compact-schema -- --target=PCBuildLocal --cleanup-backup
```

Migration tạo backup `COPY_ONLY`, nén và bật checksum trước khi đổi schema. Dry
run rollback toàn bộ thay đổi SQL. Khi apply, script giữ bảng nguồn dưới tiền tố
`pcbuild_precompact_` cho tới khi smoke test hoàn tất; cleanup chỉ xóa nhóm bảng
tạm này, không xóa file backup `.bak`. Tài khoản SQL cần quyền ghi dữ liệu và
backup database; quyền restore/verify riêng có thể cần quản trị viên.

Lệnh kiểm tra đã chạy sau khi chuyển schema:

- Có 15 khóa ngoại, đều bật và được SQL Server xác nhận tin cậy.
- `npm test`: 55/55 test qua.
- `npm run test:sql-integration`: qua; đọc corpus SQL và kiểm tra nguồn dữ liệu;
  lời gọi model LM Studio được mock.
- `npm run test:marketplace-integration`: qua; kiểm tra đăng nhập, upload ảnh,
  tin đăng, lưu tin, đề nghị/tin nhắn, cộng đồng, điều phối, chia sẻ build và
  CSRF; fixture tích hợp tự dọn sau lượt chạy.

Các lượt tích hợp này kiểm tra SQL Server thật nhưng không gọi suy luận model
LM Studio. Dùng `http://localhost:3000/health` để kiểm tra API sau khi backend
đang chạy.
