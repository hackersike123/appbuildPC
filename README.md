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
- Báo giá của một cửa hàng được lưu riêng với URL, ngày kiểm tra, tình trạng
  hàng và mức khớp SKU. Báo giá đơn lẻ không thay cho giá thị trường khu vực.
- Chat, tư vấn và nhận diện ảnh đều chạy trên LM Studio với prompt chuyên
  PCBUILD. AI Build dùng dữ liệu SQL; nếu không ghép được bằng luật tương thích,
  LM Studio chọn phương án dự phòng từ catalog SQL rút gọn.
- Model tự huấn luyện không được nạp hoặc gọi trong app/backend hiện tại; adapter
  và tập train được giữ lại để huấn luyện sau này trên phần cứng phù hợp.
- Website React trong `web_cua_hang/` dùng cùng API/SQL và không lưu phiên đăng
  nhập trong `localStorage`.

## Cấu trúc SQL

Schema PCBuild hiện dùng 13 bảng nghiệp vụ: `nguoi_dung`, `linh_kien`, `cau_hinh`,
`su_kien_nguoi_dung`, `gia_thi_truong`, `hoi_thoai_tin_nhan`, `ket_qua_quet`,
`du_lieu_ai`, `noi_dung`, `anh_tin_dang`, `de_nghi`, `tuong_tac` và
`bao_cao_noi_dung`. Database demo đã gỡ bảng `dbo.sysdiagrams` rỗng cùng các
thủ tục/hàm hỗ trợ sơ đồ SSMS; nếu bật Database Diagrams, SSMS có thể tạo lại
chúng. Khu vực được cung cấp bởi view cố định; 30 view tương thích giữ nguyên
tên truy vấn mà API và website đang sử dụng.

Các bảng được gộp theo loại dữ liệu có cùng vòng đời: cảnh báo và thông báo;
hội thoại, tin nhắn và yêu cầu hỗ trợ; ví dụ/tham khảo/huấn luyện AI; tin đăng,
bài viết và bình luận. Giá hiện tại/lịch sử cùng nằm trong `gia_thi_truong`, còn
chia sẻ build, tin nhắn đề nghị và lịch sử điều phối lưu trong JSON có kiểm tra
cấu trúc. Chi tiết bảng, ERD và hướng dẫn migration ở
[docs/database.md](./docs/database.md).

Sơ đồ quan hệ, kiểm kê dữ liệu hiện tại và lệnh nạp fixture tổng hợp nằm trong
[docs/database.md](./docs/database.md). Fixture chỉ dùng database `PCBuildLocal`
và các tài khoản có email miền `.invalid`.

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

Với database cũ chỉ có schema PCBuild lõi, `migrate:marketplace` là bước tương
thích trung gian để nhập dữ liệu Chợ PC. Sau đó chạy migration compact bên dưới
để đưa schema vận hành về 13 bảng; schema mới tạo bằng `ensure_schema.js` đã gọn
ngay từ đầu.

```powershell
cd backend
npm run migrate:marketplace -- --target=<TEN_DATABASE_TREN_MSSQL>
```

Migration marketplace thêm vai trò/hồ sơ và chín bảng tạm cho dữ liệu Chợ PC;
nó giữ nguyên catalog/tài khoản để bước compact tiếp theo gộp dữ liệu mà không
thất thoát.

Với database `PCBuildLocal` đã có schema 22 bảng, dừng backend và chạy migration
compact có kiểm soát. Dry run phải qua trước; khi apply, script tạo backup có
checksum và giữ các bảng nguồn dưới tiền tố `pcbuild_precompact_` cho tới khi
kiểm tra API và dữ liệu hoàn tất. Cleanup chỉ chạy sau khi đã nghiệm thu:

```powershell
cd backend
npm run migrate:compact-schema -- --target=PCBuildLocal --dry-run
npm run migrate:compact-schema -- --target=PCBuildLocal --apply
# Chạy sau khi đã kiểm tra dữ liệu và luồng ứng dụng
npm run migrate:compact-schema -- --target=PCBuildLocal --cleanup-backup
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

Vì backend và LM Studio chạy cùng máy, chỉ cần công khai tunnel HTTPS cho backend;
backend gọi model qua `http://127.0.0.1:3105/v1`. Không mở Local Server của
LM Studio ra Internet trong cấu hình demo này. `minh.yaml` giữ tunnel backend;
`tuan.yaml` vẫn nằm local để dùng khi backend cần gọi một LM Studio ở máy khác.
Xem [tài liệu cấu hình ngrok v3](https://ngrok.com/docs/gateway/agent/config/v3).

Cửa sổ thứ nhất chạy tunnel backend:

```powershell
ngrok config check --config="$env:USERPROFILE\minh.yaml"
ngrok start --all --config="$env:USERPROFILE\minh.yaml"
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
Lượt kiểm tra ngày 2026-12-15 đạt backend 85/85, Flutter 23/23, `flutter analyze`
sạch, website typecheck/build và tích hợp trực tiếp với SQL/API. Tích hợp
marketplace dùng tài khoản `.invalid` rồi tự dọn dữ liệu kiểm thử.

- `flutter analyze`: không có lỗi hoặc cảnh báo; `flutter test`: 23/23.
- `flutter build web --release`: thành công.
- `flutter build apk --release`: thành công; cài và mở ứng dụng trên Redmi
  23117RK66C, Android 16. Điện thoại gọi health qua tunnel backend và nhận HTTP
  200. APK được cài bằng `adb install -r`, không xóa dữ liệu ứng dụng.
- `flutter build windows --release` và `flutter run -d windows --release` đều
  thành công sau khi bổ sung Build Tools 2022, workload C++, MSVC v142 và SDK.
  Cửa sổ PCBuild mở tới màn hình chọn khu vực thủ công.
- `npm run typecheck` và `npm run build` trong `web_cua_hang/`: thành công.
- Backend `npm test`: 85/85; `npm audit`: 0 lỗ hổng; `npm run test:sql-integration` xác nhận 0 bản tham
  khảo và 0 mẫu train trong SQL runtime, 8 ví dụ AI đã duyệt và metadata của 17
  sản phẩm. Kiểm thử này dùng mock cho LM Studio.
- `npm run test:marketplace-integration`: qua đăng nhập, upload ảnh, tin đăng,
  lưu tin, đề nghị/tin nhắn, cộng đồng, điều phối, chia sẻ build và CSRF.
- Chạy thêm tích hợp với `PCBUILD_TEST_LM_STUDIO=true` đã xác nhận chat thật,
  nhận diện ảnh GPU WebP mẫu qua backend trong 29 giây, tạo cấu hình từ catalog
  SQL và nhánh fallback từ chối ngân sách không khả thi bằng `NO_VALID_BUILD`.
  Backend chuẩn hóa WebP sang JPEG cho LM Studio và giữ ảnh gốc trong lịch sử quét.
- Sau migration, database có 13 bảng vật lý, 30 view, 15 khóa ngoại được xác
  nhận tin cậy; không còn bảng lưu tạm. Dữ liệu catalog, giá, corpus và JSON được
  đối chiếu. Chi tiết ở [tài liệu database](./docs/database.md).
- SQL hậu kiểm: `DBCC CHECKDB` sạch, không có vi phạm constraint hoặc khóa ngoại
  chưa được tin cậy. Bảng `sysdiagrams` và 8 đối tượng hỗ trợ sơ đồ SSMS đã gỡ.
  `dbo.du_lieu_ai` có 8 ví dụ; giới hạn 10.000 dòng không cần xóa thêm. Bảng
  `gia_thi_truong` đang trống nên 17 sản phẩm hiện dùng giá catalog ước tính.
  API, `/docs` và `/openapi.json` trả HTTP 200. Chi tiết ở
  [báo cáo kiểm toán dữ liệu](./docs/kiem-toan-du-lieu.md).
- LM Studio cổng `3105` nạp model `qwen3-vl-8b-instruct`; chat, nhận diện ảnh
  và AI Build fallback đã được gọi thật qua backend. Local Server chỉ lắng nghe
  loopback, còn ngrok chỉ chuyển tiếp API.
- APK đã cài và mở trên Redmi `23117RK66C`, Android 16. Điện thoại gọi API qua
  HTTPS ngrok và nhận health 200. Lượt này ADB chỉ thấy một điện thoại.
- Chưa thử chụp ảnh trực tiếp bằng camera vật lý trong lượt này. Không gửi SMTP
  thật và không chạy huấn luyện model.

Giới hạn build cục bộ:

- `flutter build linux --release` đã thành công trong Ubuntu 24.04 qua Docker,
  dùng Flutter 3.47.2. Binary giữ được tiến trình giao diện 10 giây trong Xvfb
  sau khi cài GTK/GLES. Đây là smoke test với màn hình ảo, chưa kiểm chứng tăng
  tốc GPU hay thao tác desktop thực tế. WSL Ubuntu trên máy vẫn thiếu đĩa ảo.
- `flutter doctor -v` vẫn cảnh báo trạng thái license Android chưa rõ và có hai
  binary ADB trong PATH. APK vẫn build, cài và mở được. Trạng thái này thuộc cấu
  hình công cụ trên laptop, chưa làm hỏng kiểm thử hoặc build Android.
- GitHub Actions run 42 trên commit `e3f0c18` hoàn tất thành công cả 5 job:
  backend, website, Flutter trên Ubuntu cho Web/Android/Linux, Windows, và
  macOS/iOS. Workflow chạy `flutter analyze`, `flutter test`, cùng build theo
  từng runner. Xem [kết quả CI](https://github.com/hackersike123/appbuildPC/actions/runs/49489715370).
- Run 43 chỉ gồm cập nhật tài liệu. Bốn job backend, website, Windows và
  macOS/iOS đều thành công; Ubuntu bị Maven Central trả HTTP 429 khi tải Kotlin
  BOM, kể cả sau các lần thử lại. Đây là lỗi giới hạn tải dependency trên runner.
  Cùng build Android/Linux/Web đã thành công ở run 42.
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

