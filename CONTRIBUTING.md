# Đóng góp cho PCBuild

## Chuẩn bị môi trường

```powershell
flutter pub get
flutter analyze
flutter test
```

Kiểm tra các lệnh backend trong `README.md` và `backend/README.md`. Có thể chạy
ứng dụng bằng `flutter run -d chrome` hoặc kết nối thiết bị Android.

## Nhánh và pull request

- Giữ nhánh `main` ổn định, sẵn sàng phát hành.
- Đặt tên nhánh và commit dễ hiểu, ví dụ `feature/kiem-tra-dang-nhap`,
  `fix/quyen-camera-android` hoặc `chore/ci`.
- Chỉ đưa vào Git mã nguồn và tài liệu cần thiết; không commit thư mục sinh ra
  như `build/`, `.dart_tool/`, thông tin đăng nhập, khóa ký ứng dụng hoặc tệp IDE.
- Mỗi pull request cần mô tả thay đổi người dùng nhìn thấy và ghi rõ các lệnh
  đã chạy để xác minh.

## Bảo vệ dữ liệu

- Không đưa mật khẩu, token, khóa API, dữ liệu người dùng thật hoặc chuỗi kết
  nối vào repository, log hay dữ liệu ví dụ.
- Cấu hình môi trường để ở máy demo; xem hướng dẫn tại `README.md`.
- Client Flutter chỉ gọi REST API; backend dùng SQL Server và LM Studio theo
  ranh giới kiến trúc đã mô tả trong tài liệu dự án.
