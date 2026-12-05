# Nhật ký rà soát PCBuild

Cập nhật lần cuối: 2026-12-05. Hướng dẫn vận hành và kết quả kiểm thử đầy đủ
được duy trì trong [README.md](README.md).

## Kết quả kiểm tra hiện tại

- `flutter analyze` không có lỗi/cảnh báo; `flutter test` đạt 23/23.
- Build Web release và APK Android release thành công. APK mới đã cài và mở trên
  Redmi Note 9S Android 13; giao diện mang tên PCBuild, tới được bước chọn khu vực
  và đăng nhập qua tunnel.
- Backend `npm test` đạt 53/53; `npm run test:sql-integration` đọc 45.525 bản ghi
  tham khảo, 2.000 ví dụ SFT và kiểm tra nội dung prompt. LM Studio được giả lập
  trong test tích hợp.
- API khởi động mới, health và đọc catalog thành công sau khi chuyển SQL sang
  13 bảng vật lý tiếng Việt; không còn bảng `legacy_*`. Catalog có 17 linh kiện,
  giá khu vực có 51 dòng.
- LM Studio cổng `3105` và tunnel ngrok trả lời kiểm tra health/danh sách model;
  chat thật và quét ảnh mẫu từ thư viện đã được thử. Ảnh mờ trả bốn ứng viên và
  không tự xác nhận SKU. Các tài khoản và scan QA đã được xóa. Chưa chụp thử ảnh
  trực tiếp từ camera vật lý trong lượt này.
- Build Windows cục bộ bị giới hạn vì thiếu Visual Studio workload C++; CI trên
  nhánh `developer` phụ trách build các mục tiêu Linux/Web/Android, Windows,
  macOS/iOS trên runner phù hợp.
- Không gửi SMTP thật và không chạy huấn luyện model. Thư mục
  `training/tests/` hiện không có trong repository.

Chi tiết lệnh, giới hạn thiết bị và trạng thái build mới nhất xem trong
[README.md](README.md). Kiểm thử iOS qua CI chỉ biên dịch không ký; chưa thay cho
kiểm thử thiết bị hoặc phát hành App Store.

## Lịch sử dọn dẹp ngày 2026-10-23

- Xóa `build/`, `.dart_tool/`, màn hình/harness thử không còn dùng, file IDE,
  log và các script SQL dò thử không được runtime gọi.
- Giữ lại `backend/node_modules/` và cache nền tảng để các lần chạy tại máy demo
  không phải cài lại dependency.
- Giữ lại script migration cũ để tham khảo. Chúng không thuộc luồng runtime và
  không dùng làm bước kiểm tra thông thường.
- Giữ dữ liệu/cấu hình local như `backend/data.json`, `backend/login.json`,
  `backend/.env`, `tuan.yaml` và `minh.yaml` ở máy demo; Git bỏ qua các file này.

## Cấu trúc hiện tại

- Flutter: `lib/tinh_nang/`, `lib/dich_vu/api/`, `lib/ung_dung/`,
  `lib/mo_hinh/` và `lib/dung_chung/`.
- Backend: API trong `backend/duong_dan_api/`, nghiệp vụ trong
  `backend/dich_vu/`, truy vấn trong `backend/kho_sql/`, kiểm thử trong
  `backend/kiem_thu/`.
- Adapter và checkpoint trong `training/` chỉ dùng cho quy trình ngoại tuyến;
  backend runtime hiện dùng LM Studio.
- Xem [sơ đồ cấu trúc](docs/so_do_cau_truc.md) để tra luồng theo chức năng.
