# API PCBuild

API Node.js native HTTP. Runtime hiện tại truy cập SQL Server qua facade
`kho_sql.js` và các truy vấn trong `kho_sql/`.
`data.json` không còn là fallback runtime.

## Cấu trúc backend

- `server.js` kiểm tra schema tiếng Việt và chỉ mở HTTP khi SQL sẵn sàng.
- `web_cua_hang/dist` được phục vụ tại `/` khi đã build website; API vẫn nằm dưới `/api/v1`.
- `duong_dan_api/` chia endpoint theo hệ thống, tài khoản, cấu hình, quét, tư vấn và hỗ trợ; `dieu_phoi.js` điều phối request.
- `dich_vu/` chứa bảo mật/tài khoản, HTTP, AI và logic cấu hình/tương thích.
- `kho_sql.js` là facade; `kho_sql/` chia truy vấn theo tài khoản, linh kiện, cấu hình, cảnh báo, hoạt động và thị trường.
- `kiem_thu/` chứa kiểm thử backend không ghi vào database.

## Khởi động backend trên Windows

Sau khi cấu hình `.env` và cài dependencies, chạy từ thư mục backend:

```powershell
npm start
```

Node API kết nối SQL Server từ xa và nghe ở cổng `3000`. Runtime kiểm tra schema
tiếng Việt và từ chối khởi động nếu còn thiếu bảng hoặc view tương thích.
Runtime cũng yêu cầu các bảng marketplace. Khi nâng cấp database lõi hiện có,
chạy migration bổ sung một lần từ thư mục `backend`:

```powershell
npm run migrate:marketplace -- --target=<TEN_DATABASE_TREN_MSSQL>
```

Lệnh xác nhận database đích, thêm vai trò/hồ sơ cùng chín bảng tạm Chợ PC/cộng
đồng và giữ nguyên dữ liệu PCBuild hiện tại. Sau đó dừng API và chạy migration
compact ở phần dưới để gộp dữ liệu về schema 13 bảng. Không chạy ba migration
JSON cũ.
Model LM Studio cần được nạp sẵn qua Local Server theo cấu hình `LM_STUDIO_URL`;
backend không khởi động model tự huấn luyện.

Để chạy thủ công:

```powershell
cd backend
npm start
```

Xác nhận dịch vụ:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

API docs ở `http://localhost:3000/docs`; OpenAPI JSON ở
`http://localhost:3000/openapi.json`. Dừng API bằng `Ctrl+C` trong cửa sổ
console. SQL Server runtime là máy chủ từ xa.

## Kiểm thử

```powershell
cd backend
npm test
```

`npm test` chạy kiểm thử HTTP, nghiệp vụ tương thích/AI, đăng nhập, băm mật khẩu
và khôi phục mật khẩu bằng mock; các test này không kết nối hoặc ghi vào SQL.

Sau khi nạp corpus tham khảo vào SQL, kiểm tra riêng luồng SQL → backend prompt:

```powershell
npm run test:sql-integration
```

Test này chỉ đọc SQL và dùng mock cho LM Studio; nó so sánh từng trường của cả
7.992 bản tham khảo còn lưu (được chọn ổn định từ snapshot nguồn 45.525 dòng),
2.000 mẫu SFT và metadata bán lẻ của 17 sản phẩm (giá, URL, ngày kiểm tra, tồn
kho, mức khớp SKU và giá estimate) với snapshot đã kiểm chứng. Nó cũng xác nhận
backend đưa đúng nguồn/ngày snapshot/thông số vào prompt, nhưng không chạy suy
luận trên model thật.

Kiểm thử marketplace kết nối SQL và API thật, tạo tài khoản thử nghiệm dùng
email `.invalid`, xác minh đăng nhập, tải ảnh, tin đăng, lưu tin, trao đổi,
cộng đồng, kiểm duyệt, snapshot cấu hình và CSRF; cuối lượt tự xóa dữ liệu và
ảnh thử nghiệm:

```powershell
npm run test:marketplace-integration
```

Nếu cần xác minh model local thật, khởi động LM Studio rồi bật lượt chat thật:

```powershell
$env:PCBUILD_TEST_LM_STUDIO = 'true'
npm run test:marketplace-integration
```

Chỉ chạy lệnh này khi API hoạt động và database đích đã được xác nhận.

Swagger UI mở tại `http://localhost:3000/docs`. OpenAPI JSON ở
`http://localhost:3000/openapi.json`.

## JWT thật

Login:

```http
POST /api/v1/auth/login
Content-Type: application/json

{"email":"user@example.com","password":"password123"}
```

Response có JWT dạng `header.payload.signature`:

```json
{
  "accessToken": "...",
  "tokenType": "Bearer",
  "expiresIn": 3600
}
```

Gọi API cần đăng nhập bằng:

```http
Authorization: Bearer <accessToken>
```

Biến môi trường:

| Biến | Mặc định | Ý nghĩa |
|---|---:|---|
| `PORT` | `3000` | Cổng HTTP |
| `JWT_SECRET` | secret phát triển | Production bắt buộc đặt secret riêng ngẫu nhiên, tối thiểu 32 byte |
| `NODE_ENV` | - | Khi là `production`, backend từ chối khởi động nếu JWT secret thiếu/yếu hoặc còn là giá trị mẫu |
| `JWT_EXPIRES_IN` | `3600` | Thời hạn JWT, tính bằng giây |
| `MSSQL_SERVER` | - | Hostname SQL Server |
| `MSSQL_PORT` | - | Cổng SQL Server |
| `MSSQL_DATABASE` | - | Tên database |
| `MSSQL_USER` | - | Tài khoản SQL Server |
| `MSSQL_PASSWORD` | - | Mật khẩu, chỉ đặt trong `.env` |
| `MSSQL_ENCRYPT` | `false` | Bật TLS khi máy chủ yêu cầu |
| `MSSQL_TRUST_SERVER_CERTIFICATE` | `false` | Tin chứng chỉ tự ký |
| `LM_STUDIO_URL` | - | OpenAI-compatible endpoint của LM Studio |
| `LM_STUDIO_MODEL` | `qwen3-vl-8b-instruct` | Model LM Studio dùng cho chat/build |
| `LM_STUDIO_VISION_MODEL` | `LM_STUDIO_MODEL` | Model LM Studio dùng cho nhận diện ảnh |
| `LM_STUDIO_API_KEY` | - | Bearer token nếu Local Server bật xác thực |
| `LM_STUDIO_TIMEOUT_MS` | `240000` | Timeout cho mỗi lượt gọi model |

Chat, tư vấn, scan ảnh, OCR, rà SKU và AI Build fallback đều chỉ gọi LM Studio.
Mỗi tác vụ nhận system prompt chuyên PCBUILD; dữ liệu động về giá, linh kiện,
lịch sử và build chỉ lấy từ SQL. Adapter tự train không được nạp hoặc gọi khi
chạy ứng dụng; giữ nguyên tập dữ liệu và checkpoint để train sau này.

Luồng scan dùng LM Studio đọc ảnh/OCR, sau đó LM Studio xác nhận với danh sách
ứng viên SQL rút gọn và ảnh gốc. Không gửi toàn bộ catalog vận hành vào
prompt vision. Chỉ lưu
SKU khi ID cuối cùng khớp catalog SQL, confidence >= 0,9 và nội dung không mơ hồ.
Ảnh quá lớn được báo lỗi 413/422 rõ ràng thay vì lỗi parse chung.

Chat nhận catalog, build hiện tại và ví dụ hướng dẫn PC từ các bảng tiếng Việt
`linh_kien`, `cau_hinh` và `du_lieu_ai`. Cùng bảng AI còn lưu snapshot tham khảo
tĩnh và mẫu SFT theo `loai_du_lieu`; các view cũ giữ hợp đồng đọc riêng và phân
loại rõ từng nguồn. Hai nguồn AI tĩnh không thay thế catalog, giá hay logic tương
thích.
Build được ghép từ SQL trước, LM Studio chỉ tạo phương án dự phòng khi SQL
không có cấu hình hợp lệ. Với câu hỏi nguồn của build đã lưu, backend trả tóm
tắt theo `powerAssessment` SQL để giữ đúng khoảng dư/thiếu; không lấy `marginW`
thay cho margin hãng. Route scan chỉ nhận ID trong catalog khi confidence >=
0,9 và nội dung không báo mơ hồ, kể cả khi LM Studio là provider cuối cùng.

Model vision LM Studio đọc ảnh và xác nhận SKU với catalog. Pipeline detector
YOLO và adapter train được giữ ngoại tuyến; app không nạp chúng.

Ví dụ cấu hình hai model local trong `backend/.env`:

```env
LM_STUDIO_URL=http://127.0.0.1:3105/v1
LM_STUDIO_MODEL=qwen3-vl-8b-instruct
LM_STUDIO_VISION_MODEL=qwen3-vl-8b-instruct
LM_STUDIO_TIMEOUT_MS=240000
```

LM Studio phải chạy Local Server và nạp model đúng tên tại `LM_STUDIO_URL`.
Nếu LM Studio ngừng hoạt động, các tác vụ AI sẽ báo provider unavailable.
LM Studio hỗ trợ cấu hình mức GPU offload qua CLI
(`lms load --gpu off`) và qua thiết lập model.

Catalog SQL có thêm `recommendedPsuW` và `recommendedPsuSource` cho GPU. Bộ
kiểm tra PSU lấy mức lớn nhất giữa khuyến nghị của đúng model GPU, tải CPU/GPU
trong catalog nhân 1,3 cộng 100W dự phòng, và mức sàn 450W. API trả riêng tải
ước tính, mức đề nghị, PSU đang chọn, watt dư/thiếu và nguồn dữ liệu hãng.

### Cấu trúc SQL Server

Schema runtime có 13 bảng vật lý: `nguoi_dung`, `linh_kien`, `cau_hinh`,
`su_kien_nguoi_dung`, `gia_thi_truong`, `hoi_thoai_tin_nhan`, `ket_qua_quet`,
`du_lieu_ai`, `noi_dung`, `anh_tin_dang`, `de_nghi`, `tuong_tac` và
`bao_cao_noi_dung`. Khu vực là view tĩnh. Ba mươi view tương thích như
`dbo.products`, `dbo.market`, `dbo.messages` và `dbo.ai_training_examples`
chuyển tiếp sang bảng vật lý, không lưu bản sao.

Các bản ghi cùng vòng đời được phân loại bằng cột loại: sự kiện gồm cảnh báo và
thông báo; hội thoại gồm dòng chat, tin nhắn và hỗ trợ; `du_lieu_ai` gồm ví dụ,
tham khảo và mẫu train; `noi_dung` gồm tin đăng, bài viết và bình luận. Build
chia sẻ, tin nhắn đề nghị, ứng viên scan và lịch sử điều phối lưu JSON có ràng
buộc hợp lệ. Ảnh tin đăng giữ thành bảng riêng để quản lý file và thời hạn.
ERD và kiểm kê dữ liệu nằm trong [docs/database.md](../docs/database.md).

Giá catalog ước tính (`dbo.linh_kien.gia`) tách biệt với báo giá một cửa hàng.
Năm cột `gia_tham_khao_ban_le`, `url_tham_khao_ban_le`,
`ngay_kiem_tra_tham_khao_ban_le`, `tinh_trang_tham_khao_ban_le` và
`do_khop_tham_khao_ban_le` nằm ngay trong `linh_kien`, không tạo bảng thứ 14.
API trả cả hai giá trị; app ghi rõ tình trạng hàng, ngày kiểm tra và biến thể
chưa chốt. Báo giá một cửa hàng không được chuyển vào `gia_thi_truong`.

Chạy migration sau khi dừng API và tạo bản sao SQL `COPY_ONLY, CHECKSUM`. Tài
khoản quản trị kiểm tra bản sao bằng `RESTORE VERIFYONLY ... WITH CHECKSUM`, rồi
truyền đúng đường dẫn máy chủ vào `--verified-backup-path`:

```powershell
cd backend
npm run migrate:retail-references -- --target=PCBuildLocal --dry-run
npm run migrate:retail-references -- --target=PCBuildLocal --apply --verified-backup-path=/var/opt/mssql/data/<TEN_BAN_SAO_DA_XAC_MINH>.bak
```

API runtime dùng `pcbuild_runtime`, chỉ có quyền đọc dữ liệu, ghi các bảng
nghiệp vụ và cập nhật một số cột nhãn/thông số do startup duy trì. Tài khoản
`pcbuild_app` không thuộc `db_owner`, không được tạo/đổi schema, quản trị database
hoặc tạo database trên server. Cấu hình quyền có dry-run và chỉ áp dụng rõ ràng:

```powershell
npm run configure:runtime-permissions -- --target=PCBuildLocal --dry-run
npm run configure:runtime-permissions -- --target=PCBuildLocal --apply
```

Migration schema cần tài khoản DBA riêng; không cấp lại `db_owner` cho API để
chạy migration. Trước lệnh `--apply`, thiết lập `MSSQL_USER` và
`MSSQL_PASSWORD` của DBA chỉ trong phiên PowerShell hiện tại; giữ nguyên
`backend/.env` với tài khoản runtime để script kiểm tra lại quyền sau khi đổi.
Không ghi thông tin quản trị vào `backend/.env` hoặc Git.

Để chuyển database `PCBuildLocal` đang dùng schema 22 bảng, hãy dừng API, chạy
dry run, sau đó apply. Migration tạo backup `COPY_ONLY` có checksum, đối chiếu
số dòng và tạm giữ nguồn dưới tiền tố `pcbuild_precompact_`. Chạy cleanup sau
khi kiểm thử ứng dụng hoàn tất:

```powershell
cd backend
npm run migrate:compact-schema -- --target=PCBuildLocal --dry-run
npm run migrate:compact-schema -- --target=PCBuildLocal --apply
# Sau khi nghiệm thu
npm run migrate:compact-schema -- --target=PCBuildLocal --cleanup-backup
```

Với database mới, schema chỉ được tạo trên database trống và cần xác nhận đích:

```powershell
node backend/ensure_schema.js --target=<TEN_DATABASE_TREN_MSSQL>
```

### Kết nối SQL Server

Tạo `backend/.env` từ `.env.example`, sau đó đặt mật khẩu cục bộ. Không commit
file `.env`. Server hiện dùng các bảng vật lý tiếng Việt trong `sql-schema.sql`.
Chạy lệnh từ thư mục gốc để nó đọc đúng `backend/.env`; script từ chối database
đã có bảng và yêu cầu khớp tên database:

```powershell
node backend/ensure_schema.js --target=<TEN_DATABASE_TREN_MSSQL>
```

Khi khởi động, API chỉ kiểm tra schema và seed các ví dụ AI/PSU đã duyệt theo
cách lặp an toàn; API không tự đổi cấu trúc database.

Database demo `PCBuildLocal` có fixture tổng hợp cho Chợ PC, cộng đồng, tài khoản,
cấu hình, hội thoại và lịch sử quét. Script không tạo giá thị trường hoặc lịch
sử giá giả; khi SQL chưa có giá được xác minh, API dùng giá catalog và gắn nhãn
ước tính. Chỉ nạp khi muốn khôi phục bộ dữ liệu demo; script từ chối database
khác, không xóa dữ liệu, và chỉ dùng ba tài khoản `@pcbuild.invalid`. Mật khẩu
ngẫu nhiên nằm trong file local bị Git bỏ qua tại
`build/pcbuild-demo/demo-accounts.credentials`.

```powershell
cd backend
npm run seed:demo-data -- --target=PCBuildLocal --apply
npm run test:sql-integration
npm run test:marketplace-integration
```

Ảnh tin demo được sao chép từ `web_cua_hang/public/images/` vào `backend/storage/`
(thư mục này bị Git bỏ qua). Giá lịch sử cần lấy từ báo giá có nguồn và ngày
xác minh; fixture demo không tạo dữ liệu giá.

`migrate-json-to-sql.js`, `migrate_from_json.js` và `migrate_to_tables.js` là
các migration cũ, không dùng với runtime hiện tại.

## Website Chợ PC

Frontend React/TypeScript ở `web_cua_hang/` dùng cookie phiên HttpOnly và gọi
cùng REST API; không kết nối SQL/LM Studio trực tiếp. Từ thư mục website:

```powershell
npm ci
npm run typecheck
npm run build
```

`npm start` phục vụ bản build ở `http://localhost:3000/`. Khi phát triển giao
diện, `npm run dev -- --host 0.0.0.0` mở Vite ở cổng 5173 và proxy `/api` तथा
`/media` tới backend. Chi tiết luồng chức năng ở `../web_cua_hang/README.md`.

Tài khoản mới mặc định có vai trò `member`. Người quản trị phải cấp vai trò
`moderator` trực tiếp theo chính sách SQL của dự án trước khi tài khoản có thể
vào hàng đợi kiểm duyệt; không có tài khoản điều phối hoặc mật khẩu mặc định.

Kiểm tra kết nối:

```powershell
cd backend
node --env-file=.env -e "const sql=require('mssql'); sql.connect({server:process.env.MSSQL_SERVER,port:Number(process.env.MSSQL_PORT),user:process.env.MSSQL_USER,password:process.env.MSSQL_PASSWORD,database:process.env.MSSQL_DATABASE,options:{encrypt:process.env.MSSQL_ENCRYPT==='true',trustServerCertificate:process.env.MSSQL_TRUST_SERVER_CERTIFICATE==='true'}}).then(async pool=>{console.log('SQL Server connected'); await pool.close()}).catch(error=>{console.error(error.message);process.exit(1)})"
```

### Corpus tham khảo/training AI

`training/data/external_parts_2026/pc_parts_reference_full.jsonl` và các ví dụ
SFT được nhập vào `dbo.du_lieu_ai` với loại `reference` hoặc `training`.
Các view `dbo.ai_external_parts_reference` và `dbo.ai_training_examples` giữ
hợp đồng đọc riêng. Importer kiểm tra SHA-256/row count theo manifest,
giữ nguồn/commit/license/ngày snapshot, từ chối trường giá/chi phí, ghi trong
transaction và kiểm tra lại số dòng. Trước khi chạy, tạo full backup trên SQL
Server và xác nhận nó bằng `RESTORE VERIFYONLY ... WITH CHECKSUM`.

`RESTORE VERIFYONLY` cần quyền tạo database ở server scope. Hãy chạy bước này
bằng tài khoản quản trị SQL hoặc tài khoản backup được cấp quyền tạm thời rồi
thu hồi; không cấp quyền đó thường trực cho `pcbuild_app`, vì runtime không cần
tạo hay khôi phục database.

Backend chỉ truy xuất tập `reference` làm ngữ cảnh bổ sung. Tập tham khảo là ảnh
chụp có nguồn, không phải catalog vận hành hoặc dữ liệu đã xác minh lại từng
SKU; giá, tồn kho, tương thích và thông số dùng cho build phải tiếp tục lấy từ
SQL catalog hiện hành. Tập `training` được lưu để kiểm tra/huấn luyện ngoại
luồng và không được nạp vào suy luận runtime.

### Giới hạn số dòng mỗi bảng SQL

Mọi bảng vật lý trong SQL Server được giữ tối đa 10.000 dòng. Công cụ
`cap_ai_table_rows.js` kiểm tra danh sách bảng trước khi thay đổi và chỉ tiếp
tục nếu `dbo.du_lieu_ai` là bảng duy nhất vượt ngưỡng. Trước khi xóa, DBA tạo
full backup `COPY_ONLY, CHECKSUM` trên SQL Server và xác nhận bằng
`RESTORE VERIFYONLY ... WITH CHECKSUM`. Lệnh yêu cầu truyền đường dẫn `.bak` đã
xác minh, rồi xóa trong transaction và xác nhận lại số dòng của cả 13 bảng.

Để giữ nguyên tập SFT và ví dụ runtime, công cụ bảo toàn mọi dòng training, mọi
dòng example và các reference gắn với SFT hoặc có ngày kiểm chứng. Phần reference
còn lại được lấy mẫu ổn định, chia theo tỷ trọng từng loại linh kiện. Với dữ
liệu hiện tại, bảng giữ 2.000 training, 8 example và 7.992 reference. URL nguồn
chung của snapshot không được tính là kiểm chứng riêng cho từng sản phẩm.

Xem trước kế hoạch và chỉ áp dụng khi đầu ra đúng với mục tiêu:

```powershell
npm run cap:ai-table -- --target PCBuildLocal
npm run cap:ai-table -- --target PCBuildLocal --verified-backup-path /var/opt/mssql/data/PCBuildLocal_<backup-da-verify>.bak --apply
```

Tham số backup chỉ chấp nhận file `PCBuildLocal_*.bak` trong thư mục backup SQL
đã cấu hình. DBA cần chạy `RESTORE VERIFYONLY ... WITH CHECKSUM` thành công
trước khi dùng `--apply`.

Importer corpus cũng dùng cùng chính sách chọn reference và xóa dòng cũ ngoài
tập được giữ lại, nên lần nhập sau không làm bảng tăng lại quá 10.000 dòng.
Lệnh importer vẫn yêu cầu full backup SQL Server đã được xác minh trước khi ghi.

```powershell
cd backend
node import_ai_training_data.js --target PCBuildLocal --verified-backup-path /var/opt/mssql/backup/<verified-backup>.bak --apply
npm run test:sql-integration
```

Importer chỉ cho phép database `PCBuildLocal` hoặc `PCBuildLocal_AIDataTest`;
không ghi corpus vào catalog thương mại. Integration test xác nhận SQL read và
prompt routing, không gọi model thật.

Khởi động API:

```powershell
npm start
```

Các script migration hiện có thuộc hai mô hình dữ liệu khác nhau. Trước khi
chạy script nào, hãy đối chiếu `migrate-json-to-sql.js` (bảng đơn
`pcbuild_app_state`) với `migrate_to_tables.js` (các bảng quan hệ runtime) và
sao lưu database. Chưa có một lệnh migration duy nhất được xác nhận cho runtime
hiện tại.

Không commit `JWT_SECRET` hoặc dữ liệu tài khoản thật.

## Nguồn giá catalog

`dbo.products.price` là giá catalog cơ sở. Khi khu vực chưa có bản ghi giá
`dbo.market`, API trả `priceSource=catalog_estimate`; app gắn nhãn giá ước tính.
Giá này có thể dùng cho tổng build tham khảo, nhưng không tạo dữ liệu biến động,
lịch sử hay cảnh báo thị trường. Các chức năng theo dõi giá chỉ dùng bản ghi có
giá dương trong `dbo.market`. Khi có giá thật, cập nhật `dbo.market` theo
`productId` và `areaId`; schema không cần đổi.

## CRUD build để chấm bằng Swagger/Postman

Các endpoint bảo vệ bằng JWT:

```text
POST   /api/v1/builds
GET    /api/v1/builds
GET    /api/v1/builds/:id
PUT    /api/v1/builds/:id
PUT    /api/v1/builds/:id/components/:type
DELETE /api/v1/builds/:id
```

`PUT /api/v1/builds/:id` cập nhật tên, ngân sách hoặc khu vực. Endpoint
component cập nhật đúng sản phẩm trong build và trả về build mới nhất để app
không bị lệch state. Catalog seed có nhiều lựa chọn cho CPU, mainboard, GPU,
RAM, SSD, PSU và case; dữ liệu cũ sẽ được bổ sung các sản phẩm còn thiếu khi
backend khởi động.

Trong Swagger UI, bấm **Authorize**, nhập `Bearer <accessToken>`, rồi chạy
theo thứ tự register/login, POST, GET, PUT và DELETE. Backend kiểm tra
`userId`, nên tài khoản này không thể đọc hoặc xóa build của tài khoản khác.

## Public API bằng VS Code Port Forwarding

Backend phải bind `0.0.0.0`; server đã cấu hình sẵn điều này. Thực hiện:

1. Chạy backend trên máy:
   ```powershell
   cd backend
   $env:JWT_SECRET="chuoi-bi-mat-dai-khac"
   npm start
   ```
2. Trong VS Code mở **Ports** → **Forward a Port** → nhập `3000`.
3. Đặt Visibility là **Public** nếu muốn thiết bị ngoài máy truy cập.
4. Sao chép HTTPS Forwarded Address, ví dụ `https://abc-3000.app.github.dev`.
5. Kiểm tra `https://abc-3000.app.github.dev/health` và `/docs`.
6. Chạy Flutter với cùng URL:
   ```powershell
   flutter run -d chrome --dart-define=API_BASE_URL=https://abc-3000.app.github.dev
   flutter run -d <android-device> --dart-define=API_BASE_URL=https://abc-3000.app.github.dev
   ```

Không dùng `localhost` hoặc `10.0.2.2` khi app Android truy cập port public.

## Gmail SMTP và quên mật khẩu

Backend đã dùng Nodemailer để gửi email Gmail thật. Cài dependencies:

```powershell
cd backend
npm install
```

Thiết lập Gmail:

1. Bật xác minh 2 bước cho tài khoản Gmail.
2. Vào Google Account → **Security** → **2-Step Verification** →
   **App passwords**.
3. Tạo App Password mới, chọn tên `PCBuild`.
4. Sao chép mật khẩu 16 ký tự. Đây là mật khẩu SMTP, không phải mật khẩu
   Gmail thông thường.
5. Tạo file `backend/.env` (không commit file này) với:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-address@gmail.com
SMTP_PASS=xxxx xxxx xxxx xxxx
APP_BASE_URL=https://abc-3000.app.github.dev
```

`APP_BASE_URL` là URL mà người dùng có thể mở để đặt lại mật khẩu. Backend
hiện đã có sẵn trang `/reset-password`; vì vậy có thể dùng trực tiếp URL API
public (ví dụ URL ngrok/VS Code Port Forwarding). Nếu có URL Flutter Web
public riêng, đặt URL đó để sử dụng giao diện Flutter; trong cả hai trường
hợp, `API_BASE_URL` của Flutter phải trỏ về URL API.

Khởi động backend bằng Node có hỗ trợ `.env`:

```powershell
node --env-file=.env server.js
```

Hoặc dùng `npm start` sau khi đã khai báo biến môi trường trong PowerShell.

Kiểm tra kết nối SMTP:

```powershell
node --env-file=.env -e "const nodemailer=require('nodemailer'); const t=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT),secure:process.env.SMTP_SECURE==='true',auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}}); t.verify().then(()=>console.log('SMTP OK')).catch(err=>{console.error(err);process.exit(1)})"
```

Nếu dùng Gmail Workspace có chính sách chặn App Password, dùng OAuth2
hoặc SMTP relay của quản trị viên thay vì tắt bảo mật tài khoản.

Luồng đã triển khai:

```text
POST /api/v1/auth/forgot-password
  -> tạo token ngẫu nhiên, chỉ lưu hash token và expiresAt
  -> gửi link APP_BASE_URL/reset-password?token=...
POST /api/v1/auth/reset-password
  -> kiểm tra hash + hạn dùng + dùng một lần
  -> hash mật khẩu mới và cập nhật user
```

Gọi API:

```http
POST /api/v1/auth/forgot-password
Content-Type: application/json

{"email":"your-email@gmail.com"}
```

Sau khi nhận email, gửi token và mật khẩu mới:

```http
POST /api/v1/auth/reset-password
Content-Type: application/json

{"token":"token-trong-link-email","password":"matkhau-moi-8-ky-tu"}
```

Token chỉ có hiệu lực 15 phút và bị xóa sau khi sử dụng. Nếu SMTP lỗi với
tài khoản tồn tại, token tạm thời bị xóa; API vẫn trả cùng phản hồi `202` để
không tiết lộ email có đăng ký hay không. Nhật ký backend chỉ ghi mã/loại lỗi,
không ghi email hoặc token. Sau khi đặt lại thành công, token được đánh dấu đã
dùng trong cùng transaction cập nhật mật khẩu nên không thể dùng lại.

Không gửi mật khẩu qua email, không lưu reset token dạng rõ trong database,
không đưa `SMTP_PASS` lên GitHub. Khi test, dùng hộp thư riêng và xóa App
Password nếu không tiếp tục sử dụng.

Mật khẩu tài khoản mới được lưu bằng scrypt có salt riêng. Tài khoản cũ dùng
SHA-256 vẫn đăng nhập được; sau lần đăng nhập thành công đầu tiên, hash được
nâng cấp sang scrypt. Hash nằm trong `nguoi_dung.mat_khau_bam`; token khôi phục
được băm và lưu trên cùng dòng người dùng. Hãy chỉ nâng cấp đúng database đích.
