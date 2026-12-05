# PCBuild

Ứng dụng Flutter cho Web và Android để xây cấu hình PC, xem giá theo khu vực,
kiểm tra tương thích, lưu build theo tài khoản, quét linh kiện và hỏi trợ lý PC.

## Kiến trúc

```text
Flutter Web / Android
        | REST + JWT
        v
Node.js API :3000 ------> SQL Server từ xa
        |
        +---------------> LM Studio (chat, scan, AI Build fallback)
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

## Yêu cầu

- Windows, Flutter stable, Dart và Android SDK nếu chạy Android.
- Chrome/Edge nếu chạy Web.
- Node.js 20+ và dependencies trong `backend/node_modules`.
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

SQL Server là máy chủ từ xa nên không cần bật dịch vụ SQL cục bộ. Khi khởi động,
API tự đảm bảo schema tính năng cần thiết. Chỉ chạy
`node backend/ensure_schema.js` khi tạo database mới hoặc chủ động chuẩn bị
schema; không chạy các migration JSON cũ lên database runtime hiện tại.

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

Khởi động backend trên database đã xác nhận. `npm start` tự chạy bước đảm bảo
schema tính năng; không dùng database production nếu chưa cho phép thay đổi schema.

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

## Kế hoạch mở rộng marketplace và cộng đồng

Kiến trúc, MVP, API và các giai đoạn triển khai website mua bán/trao đổi/build PC
được ghi trong [docs/marketplace-community-roadmap.md](./docs/marketplace-community-roadmap.md).
Brief tiếng Việt để tạo giao diện trong Figma ở
[docs/figma-marketplace-brief.txt](./docs/figma-marketplace-brief.txt).

## Kiểm tra và build

```powershell
flutter pub get
flutter analyze
flutter test
flutter build web
flutter build apk --debug
```

```powershell
cd backend
npm test
node --check server.js
npm run test:sql-integration
```

Kiểm tra gần nhất ngày 2026-12-05:

- `flutter analyze`: không có cảnh báo hoặc lỗi.
- `flutter test`: đạt 21/21.
- `flutter build web` và `flutter build apk --debug`: thành công.
- Backend `npm test`: đạt 40/40; cú pháp 38 file JavaScript của dự án đạt.
- Python `unittest` trong `training/tests/`: đạt 10/10.
- `npm run test:sql-integration`: đọc 45.525 bản ghi tham khảo và 2.000 ví dụ từ SQL; bước này kiểm tra prompt bằng LM Studio giả lập.

Kiểm tra runtime trên máy demo:

- Backend chạy cổng `3000`; health và đọc catalog SQL hoạt động. Bootstrap schema hoàn tất.
- Smoke test đăng ký, đăng nhập và chat AI bằng tài khoản tổng hợp đạt HTTP 200; tài khoản được xóa sau kiểm tra.
- Smoke test quét ảnh minh họa qua tunnel đạt HTTP 201 (tạo bản quét, 4 ứng viên SQL) sau 141 giây; tài khoản và dữ liệu thử đã được xóa.
- LM Studio chạy cổng `3105`; hai model khả dụng. Chat qua backend và trực tiếp qua tunnel đều sinh phản hồi.
- Hai tunnel ngrok cho backend và LM Studio hoạt động; health, đọc catalog và danh sách model trả kết quả qua HTTPS.
- Không gửi email SMTP thật và không chạy huấn luyện model.

Giới hạn kiểm tra nền tảng trên máy Windows này:

- APK Android biên dịch được; Flutter chưa thấy thiết bị Android, và `flutter doctor` báo chưa xác nhận Android SDK licenses.
- Chưa build ứng dụng desktop Windows vì máy thiếu Visual Studio với workload C++.
- Chưa build Linux, macOS hoặc iOS trên máy Windows này; cần môi trường Linux hoặc macOS/Xcode tương ứng.

GitHub Actions trong `.github/workflows/kiem-tra.yml` khóa Flutter ở phiên bản
3.50.2, chạy analyzer/test và build Web, Android, Linux, Windows, macOS, iOS
trên runner của từng hệ điều hành. Mã ứng dụng cũng đã kiểm tra trên Flutter
3.47.2 tại máy demo.
iOS được biên dịch không ký để kiểm tra mã nguồn; phát hành lên cửa hàng và chạy
trên thiết bị thật cần thêm bước ký/phân phối và kiểm thử thiết bị.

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
training/                             Notebook và công cụ huấn luyện ngoại tuyến
android/, ios/, web/, windows/...     Thư mục nền tảng do Flutter/SDK yêu cầu
```

Tên thư mục mã nguồn riêng của dự án dùng tiếng Việt không dấu để dễ tìm và
tránh lỗi đường dẫn trên Windows. Giữ nguyên các tên điểm vào và thư mục nền
tảng mà Flutter, Android Studio, Xcode và công cụ huấn luyện yêu cầu.
Chi tiết cách lần theo một chức năng từ màn hình đến SQL/LM Studio ở
[docs/so_do_cau_truc.md](./docs/so_do_cau_truc.md).

Không commit `backend/.env`, mật khẩu SQL, JWT secret hoặc SMTP app password.

