# Nhật ký rà soát PCBuild

Cập nhật lần cuối: 2026-12-05. Hướng dẫn vận hành và kết quả kiểm thử đầy đủ
được duy trì trong [README.md](README.md).

## Kết quả kiểm tra hiện tại

- Flutter: `flutter analyze` sạch, `flutter test` đạt 21/21; Web và APK Android
  debug build thành công.
- Backend: `npm test` đạt 40/40; tích hợp đọc dữ liệu SQL đạt 45.525 bản ghi
  tham khảo và 2.000 ví dụ huấn luyện.
- Huấn luyện ngoại tuyến: `training/tests/` đạt 10/10 bằng `unittest`.
- Runtime: backend, SQL Server, LM Studio và hai tunnel ngrok đã kết nối; health,
  catalog, chat và quét ảnh demo đều phản hồi. Dữ liệu tài khoản thử đã được dọn.
- GitHub Actions kiểm tra Flutter trên Linux, Windows, macOS và build Web,
  Android, Linux, Windows, macOS, iOS trên runner phù hợp.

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
