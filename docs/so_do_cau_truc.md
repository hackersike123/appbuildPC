# Cách tìm mã trong PCBuild

## Luồng dữ liệu

Flutter trong `lib/` gọi API Node.js qua REST. Backend lấy dữ liệu sản phẩm,
giá, cấu hình và tài khoản từ SQL Server; LM Studio chỉ xử lý chat, đọc ảnh và
phương án tạo cấu hình dự phòng. Không đặt truy cập SQL hoặc khóa AI trong app.

## Tìm theo chức năng

| Việc cần sửa | Bắt đầu tìm ở | Sau đó kiểm tra |
|---|---|---|
| Màn hình đăng nhập/đăng ký/khôi phục mật khẩu | `lib/tinh_nang/tai_khoan/` | `lib/dich_vu/api/tai_khoan.dart` → `backend/duong_dan_api/cong_khai.js` → `backend/dich_vu/tai_khoan.js` |
| Trang chủ, khu vực, thông báo | `lib/tinh_nang/trang_chu/` | `lib/dich_vu/api/` → `backend/duong_dan_api/cong_khai.js` |
| Tạo và lưu cấu hình PC | `lib/tinh_nang/xay_dung_pc/` | `lib/dich_vu/api/cau_hinh_pc.dart` → `backend/duong_dan_api/cau_hinh_pc.js` → `backend/dich_vu/cau_hinh_pc.js` |
| Tương thích và công suất PSU | `lib/tinh_nang/tuong_thich/` | `backend/dich_vu/cau_hinh_pc.js` |
| Danh mục linh kiện | `lib/tinh_nang/linh_kien/` | `lib/dich_vu/api/danh_muc_linh_kien.dart` → `backend/kho_sql/linh_kien.js` |
| So giá và lịch sử giá | `lib/tinh_nang/so_sanh_gia/` | `lib/dich_vu/api/gia_ho_tro.dart` → `backend/kho_sql/thi_truong.js` |
| Cảnh báo giá | `lib/tinh_nang/canh_bao_gia/` | `lib/dich_vu/api/thong_bao_canh_bao.dart` → `backend/kho_sql/canh_bao_gia.js` |
| Quét linh kiện | `lib/tinh_nang/quet_linh_kien/` | `backend/duong_dan_api/quet_linh_kien.js` → `backend/dich_vu/ai.js` |
| Chat và tư vấn AI | `lib/tinh_nang/tu_van_ai/` | `lib/dich_vu/api/tu_van_ai.dart` → `backend/duong_dan_api/tu_van_ai.js` |
| Kết nối SQL, câu truy vấn | - | `backend/kho_sql.js` và `backend/kho_sql/` |
| Giao diện dùng lại, kiểu dữ liệu | `lib/dung_chung/`, `lib/mo_hinh/` | - |

## Thư mục mã nguồn

- `lib/main.dart`: điểm vào Flutter; giữ nguyên tên này để lệnh Flutter hoạt động.
- `lib/ung_dung/`: khởi chạy ứng dụng, giao diện chính và điều hướng.
- `lib/tinh_nang/`: giao diện chia theo chức năng người dùng.
- `lib/dich_vu/api/`: các nhóm lời gọi REST; không truy cập SQL/model trực tiếp.
- `lib/cau_hinh/`, `lib/mo_hinh/`, `lib/dung_chung/`: cấu hình, kiểu dữ liệu và giao diện chung.
- `backend/server.js`: điểm vào Node.js; `npm start` phụ thuộc tên này.
- `backend/duong_dan_api/`: nhận, kiểm tra và điều phối từng nhóm endpoint.
- `backend/dich_vu/`: nghiệp vụ, bảo mật/tài khoản, AI và tiện ích HTTP.
- `backend/kho_sql.js`: facade; `backend/kho_sql/`: truy vấn theo bảng/chức năng.
- `backend/kiem_thu/`: kiểm thử backend.
- `training/`: mã và notebook huấn luyện ngoại tuyến; không được app nạp khi chạy.

Tên thư mục riêng của dự án dùng tiếng Việt không dấu. Giữ nguyên các thư mục
và tên điểm vào do Flutter, Android, iOS, Windows, Web và notebook Colab yêu cầu.
Không đổi tên endpoint API, tên cột SQL hoặc định dạng dữ liệu lưu trữ khi chỉ
sắp xếp lại mã nguồn.

## Quy tắc tìm và sửa lỗi

1. Xác định màn hình hoặc API đang lỗi.
2. Đi theo luồng Flutter → REST API → nghiệp vụ backend → SQL/LM Studio.
3. Sửa tại lớp sở hữu hành vi; giữ nguyên ranh giới giữa client, backend và SQL.
4. Viết test hồi quy trước khi sửa nghiệp vụ; không kết nối database runtime trong test đơn vị.
5. Chạy `flutter analyze`, `flutter test` và `cd backend; npm test` sau thay đổi.

## Thư mục nền tảng và cấu hình

`android/`, `ios/`, `web/`, `windows/`, `macos/`, `linux/`, `.vscode/`, `.codex/`
và `.agents/` giữ tên chuẩn của SDK/công cụ. Các file nhị phân, file sinh tự động,
notebook cùng đường dẫn được Colab tham chiếu không đổi tên trong đợt sắp xếp
mã runtime này.
