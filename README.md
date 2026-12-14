# PCBuild

PCBuild gồm ứng dụng Flutter cho Web/Android và website React cho Chợ PC, cộng
đồng, hộp thư và chia sẻ cấu hình. Backend Node.js phục vụ cả hai giao diện.

## Kiến trúc

```text
Flutter Web / Android
        | REST + JWT
        v
Node.js API :3000 ------> SQL Server từ xa
        |
        +---------------> LM Studio (chat, scan, AI Build fallback)
        |
        +---------------> React storefront (static build served by API)
```

- Flutter gọi API Node.js; client không kết nối trực tiếp tới SQL hoặc model AI.
- Backend dùng SQL Server làm nguồn dữ liệu cho tài khoản, catalog, giá, build,
  lịch sử quét và thông báo. `backend/data.json` chỉ còn phục vụ dữ liệu migration cũ.
- Nếu một linh kiện chưa có giá khu vực trong `dbo.market`, app hiển thị giá
  catalog ước tính từ `dbo.products.price` với nhãn riêng. Giá ước tính không
  được dùng làm biến động, lịch sử hoặc cảnh báo giá thị trường.
- Chat, tư vấn và nhận diện ảnh đều chạy trên LM Studio với prompt chuyên
  PCBUILD. AI Build dùng dữ liệu SQL; nếu không ghép được bằng luật tương thích,
  LM Studio chọn phương án dự phòng từ catalog SQL rút gọn.
- Model tự huấn luyện không được nạp hoặc gọi trong app/backend hiện tại; adapter
  và tập train được giữ lại để huấn luyện sau này trên phần cứng phù hợp.
- Website React trong `web_cua_hang/` dùng cùng API/SQL và không lưu phiên đăng
  nhập trong `localStorage`.

## Cấu trúc SQL

Database PCBuild dùng 22 bảng vật lý sau khi cài phần bổ sung Chợ PC. 13 bảng
cốt lõi gồm `nguoi_dung`,
`khu_vuc`, `linh_kien`, `cau_hinh`, `canh_bao_gia`, `gia_thi_truong`,
`hoi_thoai_tin_nhan`, `ket_qua_quet`, `thong_bao`, `yeu_cau_ho_tro`,
`vi_du_tu_van_ai`, `tham_khao_linh_kien_ai` và `du_lieu_huan_luyen_ai`.

Chín bảng bổ sung là `tin_dang`, `anh_tin_dang`, `de_nghi`,
`tin_nhan_trao_doi`, `noi_dung_cong_dong`, `tuong_tac`, `bao_cao_noi_dung`,
`nhat_ky_dieu_phoi` và `chia_se_cau_hinh`. Phần bổ sung thêm vai trò và giới
thiệu hồ sơ người dùng, còn lại giữ nguyên dữ liệu PCBuild hiện có.

`gia_thi_truong` lưu cả giá hiện tại lẫn lịch sử; `hoi_thoai_tin_nhan` lưu dòng
hội thoại và tin nhắn; `ket_qua_quet.ung_vien_json` giữ danh sách ứng viên ngay
cùng kết quả quét. Thông tin đặt lại mật khẩu nằm trên dòng người dùng. Ba bảng
AI vẫn tách riêng để dữ liệu tham khảo, ví dụ hướng dẫn và dữ liệu huấn luyện
không bị trộn lẫn.

Các view như `dbo.products`, `dbo.market` và `dbo.ai_training_examples` giữ
tương thích cho REST API và công cụ đọc dữ liệu cũ. Đây là view, không phải bảng
vật lý bổ sung.

## Chức năng

- Tài khoản, đăng nhập JWT, khôi phục mật khẩu qua SMTP.
- Chọn CPU, mainboard, GPU, RAM, SSD, PSU, case và tản nhiệt.
- Tính tổng giá theo khu vực; phân tích tương thích từ hai linh kiện trở lên;
  linh kiện còn thiếu không ngăn việc kiểm tra.
- Kiểm tra PSU với tải ước tính, mức đề nghị, PSU đã chọn và watt dư/thiếu.
- Tự kiểm tra tương thích lại sau khi thêm hoặc gỡ linh kiện; hiện cảnh báo,
  lý do và linh kiện thay thế ngay trong trang build.
- Tạo, lưu, mở, cập nhật, nhân bản và xóa build theo tài khoản.
- Vào mục So giá để chọn 2–3 món, dùng nút so sánh cố định và xem giá/lịch sử
  trực quan. Có thể quản lý cảnh báo giá.
- Lưu lịch sử quét vào SQL; linh kiện nhận diện được có thể tạo build nháp.
- Hoạt ảnh mô hình lắp ráp PC theo linh kiện đã chọn.
- Chợ linh kiện: đăng tin có ảnh, tìm/lọc, lưu tin, gửi đề nghị và trao đổi tin
  nhắn; chấp nhận đề nghị không tạo đơn hàng hoặc thanh toán.
- Cộng đồng có bài viết, bình luận, báo cáo vi phạm và hàng đợi điều phối.
- Trang tài khoản quản lý hồ sơ, tin đăng, hội thoại, cấu hình PC và liên kết
  chia sẻ snapshot có thể thu hồi.

## Yêu cầu

- Windows, Flutter stable, Dart và Android SDK nếu chạy Android.
- Chrome/Edge nếu chạy Web.
- Node.js 20+ và dependencies trong `backend/node_modules`.
- Node.js 22+ và npm cho website trong `web_cua_hang/`.
- LM Studio với model đã tải và Local Server khớp `backend/.env` để chạy các tác vụ AI.
- Python 3.11 và môi trường `.venv-ai-training` chỉ cần nếu train/eval local.
- Huấn luyện có notebook riêng cho Google Colab; cần đăng nhập Google, bật GPU
  runtime và có đủ quota Colab. Không cần LLM API token để chạy train.
- Truy cập được SQL Server đã cấu hình trong `backend/.env`.
- GPU phù hợp được khuyến nghị cho các phiên train trong tương lai; app hiện tại
  không nạp model QLoRA.

## Cài đặt lần đầu

Tại thư mục gốc:

```powershell
flutter pub get
```

```powershell
cd backend
npm install
```

```powershell
cd web_cua_hang
npm ci
```

Tạo `backend/.env` từ [backend/.env.example](./backend/.env.example), rồi điền
thông tin SQL/JWT và cấu hình LM Studio. Không đưa `.env` hoặc secret vào Git.
Môi trường train được tách riêng; xem [training/README.md](./training/README.md)
nếu cần tiếp tục huấn luyện model ngoài luồng chạy ứng dụng.

## Công cụ phát triển VS Code/Codex

- Mở **Extensions: Show Recommended Extensions** trong VS Code để cài Flutter/Dart, Google Colab, Python/Pylance, SQL Server, REST Client, PowerShell và YAML tooling được khai báo trong `.vscode/extensions.json`.
- `.vscode/mcp.json` cung cấp Context7 để tra tài liệu và DBHub để duyệt SQL Server. DBHub chỉ cho phép truy vấn đọc, giới hạn tối đa 200 dòng và lấy thông tin kết nối từ `backend/.env` qua launcher cục bộ; không ghi chuỗi kết nối vào cấu hình. DBHub cần Node.js 22.5+, trong khi backend riêng vẫn hỗ trợ Node.js 20+.
- Codex đọc hướng dẫn dự án từ `AGENTS.md`, skill từ `.agents/skills/`, agent profiles từ `.codex/agents/` và hook từ `.codex/hooks.json`. Hook chặn ba migration cũ không tương thích runtime; lệnh `ensure_schema.js` chỉ nhận nhắc nhở kiểm tra DB đích.
- Plugin `pcbuild-context7` đóng gói skill tra tài liệu và MCP Context7. Để cài cho người dùng Codex khác trong workspace, chạy `codex plugin marketplace add ./` tại thư mục gốc, sau đó `codex plugin add pcbuild-context7@pcbuild-project-tools`. Endpoint Context7 có thể dùng không cần API key; API key miễn phí tăng hạn mức.
- Codex yêu cầu duyệt/trust hook lần đầu qua `/hooks`. Chỉ trust hook sau khi xem nội dung `.codex/hooks.json` và `.codex/hooks/db-script-guard.cjs`.

## Khởi động Node API trên Windows

Sau khi cấu hình `backend/.env` và cài dependencies, chạy API từ thư mục backend:

```powershell
cd backend
npm start
```

API dùng SQL Server đã cấu hình và nghe ở cổng `3000`. Nạp model trong LM Studio
riêng và cấu hình `LM_STUDIO_URL`, `LM_STUDIO_MODEL` cùng
`LM_STUDIO_VISION_MODEL` trong `backend/.env`. Backend không nạp model tự train.

Kiểm tra trạng thái:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

API docs: <http://localhost:3000/docs> · OpenAPI:
<http://localhost:3000/openapi.json>

SQL Server là máy chủ từ xa nên không cần bật dịch vụ SQL cục bộ. API kiểm tra
schema đã sẵn sàng rồi mới mở cổng; API không tự tạo hoặc đổi bảng khi khởi
động. Nó có bước ghi lặp an toàn để thêm ví dụ AI đã duyệt và cập nhật khuyến
nghị PSU của một số GPU trong catalog SQL.

Website cần schema marketplace bổ sung. Với database đã có schema PCBuild cốt
lõi, chạy migration bổ sung một lần sau khi xác nhận đúng database đích:

```powershell
cd backend
npm run migrate:marketplace -- --target=<TEN_DATABASE_TREN_MSSQL>
```

Migration chỉ thêm hai cột hồ sơ và chín bảng Chợ PC/cộng đồng; không chuyển
hoặc xóa dữ liệu catalog hay tài khoản hiện có.

Với database PCBuild cũ, dừng backend rồi nâng cấp một lần bằng lệnh dưới đây.
Script xác nhận đúng `PCBuildLocal`, đối chiếu số dòng trong transaction và giữ
các bảng nguồn đã gộp dưới tên `legacy_*` để kiểm tra. Sau khi API và demo hoạt
động ổn định, xóa các bảng tạm bằng lệnh dọn riêng:

```powershell
node backend/migrate_schema_tieng_viet.js --target=PCBuildLocal
# Chạy sau khi đã kiểm tra dữ liệu và luồng ứng dụng
node backend/cleanup_legacy_sql_tables.js --target=PCBuildLocal --drop-verified-legacy
```

Với database mới, script `ensure_schema.js` chỉ chạy khi các bảng dbo còn trống
và yêu cầu xác nhận đích rõ ràng:

```powershell
node backend/ensure_schema.js --target=<TEN_DATABASE_TREN_MSSQL>
```

Không dùng các migration JSON cũ lên database runtime.

LM Studio là provider AI duy nhất của ứng dụng. Catalog, giá, lịch sử giá, build
SQL và kiểm tra tương thích vẫn truy vấn SQL; tác vụ tạo câu trả lời, nhận diện
ảnh và build dự phòng dùng model LM Studio theo prompt riêng của PCBUILD.

### Khởi động thủ công

```powershell
cd backend
npm start
```

## Chạy Flutter

Chỉ cần chạy Flutter khi muốn mở client; backend không tự mở giao diện.

Chrome trên cùng máy:

```powershell
flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:3000
```

Android Emulator trên cùng máy:

```powershell
flutter devices
flutter run -d <emulator-id> --dart-define=API_BASE_URL=http://10.0.2.2:3000
```

Điện thoại thật cần gọi được địa chỉ LAN của máy backend, ví dụ
`http://<IP-may-tinh>:3000`, hoặc URL HTTPS của tunnel. Không dùng `localhost`
trên điện thoại; cần cho phép kết nối qua firewall nếu dùng LAN. Backend gọi
model qua endpoint `LM_STUDIO_URL` trong cấu hình backend.

## Chạy website Chợ PC

Chạy chế độ phát triển với proxy REST tới backend:

```powershell
cd web_cua_hang
npm run dev -- --host 0.0.0.0
```

Vite mở ở `http://localhost:5173`; API và ảnh được chuyển tiếp tới cổng 3000.
Để tạo bản phát hành, chạy `npm ci`, `npm run typecheck`, `npm run build`.
Backend phục vụ `web_cua_hang/dist` tại `/`, nên demo chung không cần máy chủ
website riêng.

## Dữ liệu và giới hạn AI

Runtime dùng LM Studio cho chat, nhận diện ảnh và AI Build dự phòng. Adapter,
checkpoint và công cụ train/eval trong `training/` chỉ dùng ngoại tuyến; backend
không nạp chúng. SQL Server là nguồn dữ liệu chuẩn cho tài khoản, catalog, giá,
thông số và tương thích. Giá ước tính từ catalog luôn được phân biệt với giá thị
trường; lịch sử giá chỉ hình thành từ dữ liệu SQL.

Chi tiết về tập dữ liệu, train, đánh giá và hai notebook Colab cho QLoRA/detector
ở [training/README.md](./training/README.md). API, SQL, Swagger và SMTP được mô tả
trong [backend/README.md](./backend/README.md).

## Chạy bản demo qua ngrok

Giữ `backend/.env`, `tuan.yaml` và `minh.yaml` trên máy demo. Repository đã bỏ qua
các file cấu hình này; không chép token ngrok, thông tin SQL, JWT hoặc SMTP vào
Git. Tạo `backend/.env` từ `.env.example` và đặt `LM_STUDIO_URL` trỏ tới cổng
Local Server cùng model khớp `LM_STUDIO_MODEL` và `LM_STUDIO_VISION_MODEL`.

Mở Local Server trong LM Studio, nạp model đã cấu hình, rồi kiểm tra server:

```powershell
lms load <ten-model>
lms server start --port 3105
lms server status
```

Khởi động backend sau khi schema SQL tiếng Việt đã được tạo hoặc nâng cấp. `npm
start` kiểm tra schema rồi mới mở API; không tự thay đổi cấu trúc database.

```powershell
cd backend
npm start
Invoke-RestMethod http://localhost:3000/health
```

Hai file YAML v3 cấu hình hai `endpoints` riêng. Mở hai cửa sổ PowerShell để chạy
từng agent; ngrok thay danh sách `endpoints` khi gộp nhiều file v3. Xem
[tài liệu cấu hình ngrok v3](https://ngrok.com/docs/gateway/agent/config/v3).

Cửa sổ thứ nhất chạy tunnel backend:

```powershell
ngrok config check --config="$env:USERPROFILE\minh.yaml"
ngrok start --all --config="$env:USERPROFILE\minh.yaml"
```

Cửa sổ thứ hai chạy tunnel LM Studio ở cổng kiểm tra ngrok `4041`:

```powershell
$override = Join-Path $env:TEMP 'pcbuild-ngrok-agent-4041.yaml'
$yaml = "version: 3`nagent:`n  web_addr: 127.0.0.1:4041`n"
[System.IO.File]::WriteAllText($override, $yaml, [System.Text.UTF8Encoding]::new($false))
ngrok config check --config="$env:USERPROFILE\tuan.yaml"
ngrok start --all --config="$env:USERPROFILE\tuan.yaml,$override"
```

Dùng URL HTTPS của tunnel backend khi chạy Web hoặc điện thoại thật:

```powershell
flutter run -d chrome --dart-define=API_BASE_URL=https://<URL-backend-ngrok>
```

`localhost` chỉ dùng trên máy chạy backend; điện thoại cần URL HTTPS của tunnel
hoặc địa chỉ LAN. Dừng API bằng `Ctrl+C`; dừng ngrok bằng `Ctrl+C` trong cửa sổ
tunnel. Không ghi URL tunnel hoặc nội dung YAML vào mã nguồn.

## Thiết kế marketplace và cộng đồng

Hướng dẫn website hiện tại ở [web_cua_hang/README.md](./web_cua_hang/README.md).
Roadmap và quyết định kiến trúc được lưu ở
[docs/marketplace-community-roadmap.md](./docs/marketplace-community-roadmap.md).
Brief giao diện tiếng Việt ở [docs/figma-marketplace-brief.txt](./docs/figma-marketplace-brief.txt).

## Kiểm tra và build

```powershell
flutter pub get
flutter analyze
flutter test
flutter build web
flutter build apk --release
flutter build windows --release
```

```powershell
cd backend
npm test
node --check server.js
npm run test:sql-integration
npm run test:marketplace-integration
```

Website: `npm run typecheck` và `npm run build` trong `web_cua_hang/`.
Lượt kiểm tra hiện tại đạt backend 53/53, Flutter 23/23, `flutter analyze` sạch,
website typecheck/build và tích hợp marketplace trực tiếp với SQL/API. Tích hợp
dùng tài khoản kiểm thử `.invalid` rồi dọn dữ liệu sau lượt chạy.

Kết quả kiểm tra trước đây trên máy demo ngày 2026-12-05 (Flutter 3.47.2):

- `flutter analyze`: không có lỗi hoặc cảnh báo.
- `flutter test`: đạt 23/23.
- `flutter build web --release`: thành công, cấu hình API qua HTTPS ngrok.
- `flutter build apk --release`: thành công; đã cài lên Redmi Note 9S Android 13,
  mở được giao diện PCBuild và đi tới màn hình tài khoản/khu vực qua tunnel.
- Backend `npm test`: đạt 53/53; `npm run test:sql-integration` đọc trực tiếp SQL,
  khớp 45.525 bản ghi tham khảo, 2.000 ví dụ SFT và xác nhận prompt dùng nguồn
  SQL. Model được giả lập trong bài tích hợp này.
- Backend khởi động mới sau khi dọn schema; SQL có 13 bảng vật lý, không còn bảng
  `legacy_*`, API đọc 17 linh kiện và 51 giá khu vực.
- LM Studio chạy cổng `3105`; model chat/thị giác `qwen3-vl-8b-instruct` và model
  embedding khả dụng. Chat thật và quét ảnh mẫu lấy từ thư viện đã được kiểm tra
  qua backend/tunnel; ảnh mờ trả bốn ứng viên, không tự xác nhận SKU. Dữ liệu tài
  khoản và scan QA đã được xóa. Chưa kiểm thử chụp trực tiếp bằng camera vật lý
  trong lượt này.
- API local và tunnel ngrok trả health thành công. Không gửi SMTP thật và không
  chạy huấn luyện model.

Giới hạn build cục bộ:

- `flutter build windows --release` chưa chạy được vì máy thiếu Visual Studio với
  workload Desktop development with C++.
- Không thể build Linux trên Windows này hoặc build macOS/iOS nếu không có runner
  Linux/macOS và Xcode tương ứng. GitHub Actions trong
  `.github/workflows/kiem-tra.yml` chạy analyzer/test cùng Web, Android, Linux,
  Windows, macOS và iOS trên runner phù hợp mỗi khi đẩy nhánh `developer`.
- iOS được build không ký trong CI; phát hành hoặc cài trên thiết bị thật cần
  chứng chỉ, cấu hình phân phối và bước kiểm tra riêng.

Adapter và checkpoint trong `training/` vẫn là artifact ngoại tuyến. Chi tiết về dữ liệu và quy trình huấn luyện nằm trong [training/README.md](./training/README.md).

## Cấu trúc chính

```text
lib/main.dart                         Điểm vào Flutter (tên bắt buộc của Flutter)
lib/ung_dung/                         Khởi chạy ứng dụng, giao diện chính, điều hướng
lib/tinh_nang/                        Màn hình theo chức năng: build, giá, quét, tư vấn...
lib/dich_vu/api/                      Các lời gọi REST, chia theo tài khoản/giá/build/AI
lib/mo_hinh/                          Kiểu dữ liệu phía Flutter
lib/dung_chung/                       Thành phần giao diện dùng lại
lib/cau_hinh/                         Cấu hình client
backend/server.js                     Điểm vào Node.js (npm start cần tên này)
backend/duong_dan_api/                Điều phối và xử lý từng nhóm API
backend/dich_vu/                      Tài khoản/bảo mật, AI, tương thích và HTTP
backend/kho_sql.js                    Điểm gom các thao tác SQL
backend/kho_sql/                      Truy vấn SQL theo tài khoản/giá/build/hoạt động
backend/kiem_thu/                     Kiểm thử tự động backend
web_cua_hang/                         Website React/TypeScript Chợ PC và cộng đồng
backend/marketplace-schema.sql        Schema bổ sung cho Chợ PC và cộng đồng
training/                             Notebook và công cụ huấn luyện ngoại tuyến
android/, ios/, web/, windows/...     Thư mục nền tảng do Flutter/SDK yêu cầu
```

Tên thư mục mã nguồn riêng của dự án dùng tiếng Việt không dấu để dễ tìm và
tránh lỗi đường dẫn trên Windows. Giữ nguyên các tên điểm vào và thư mục nền
tảng mà Flutter, Android Studio, Xcode và công cụ huấn luyện yêu cầu.
Chi tiết cách lần theo một chức năng từ màn hình đến SQL/LM Studio ở
[docs/so_do_cau_truc.md](./docs/so_do_cau_truc.md).

Không commit `backend/.env`, mật khẩu SQL, JWT secret hoặc SMTP app password.

