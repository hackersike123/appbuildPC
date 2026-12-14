# Website Chợ PC

Frontend React/TypeScript lấy từ source website mới nhất trong `code.zip` và đã
kết nối với REST API/SQL Server của PCBuild. Website không truy cập SQL Server
hay LM Studio trực tiếp. Backend Node.js phục vụ bản build tại `/`.

## Chức năng

- Chợ linh kiện: xem, tìm, lọc và tải thêm tin; đăng tin bán/đổi/tặng với 1–6
  ảnh JPEG, PNG hoặc WebP (tối đa 5 MB mỗi ảnh); lưu tin và quản lý tin của mình.
- Trao đổi riêng theo tin đăng: gửi đề nghị mua/đổi, nhắn tin, trả giá, chấp
  nhận, từ chối hoặc đóng trao đổi. Chức năng này không tạo đơn hàng, thanh toán,
  vận chuyển hoặc cam kết bảo hành.
- Cộng đồng: đăng bài, đọc và bình luận; gửi báo cáo nội dung.
- Tài khoản: đăng nhập/đăng ký, cập nhật hồ sơ, quản lý cấu hình PC, chia sẻ
  snapshot công khai và thu hồi liên kết chia sẻ.
- Điều phối: hàng đợi báo cáo, ẩn/khôi phục nội dung và nhật ký xử lý; chỉ tài
  khoản có vai trò `moderator` được backend cấp quyền.

Toàn bộ listing, hội thoại, tương tác, báo cáo và snapshot được lưu qua SQL
Server. Ảnh nằm trong `backend/storage/marketplace/`, gắn metadata/ownership ở
SQL và thư mục lưu ảnh được loại khỏi Git.

## Cài đặt và phát triển

Yêu cầu Node.js 22+ và npm. Cài gói từ thư mục này:

```powershell
npm ci
npm run typecheck
npm run dev -- --host 0.0.0.0
```

Vite chạy ở `http://localhost:5173`, proxy API và ảnh tới backend cổng 3000.
Backend cần `backend/.env`, schema SQL đầy đủ và đang chạy.

## Build và chạy chung với backend

```powershell
npm run typecheck
npm run build
```

Lệnh build tạo `dist/`; backend phục vụ thư mục này tại `http://localhost:3000/`.
Sau khi cập nhật frontend, chạy lại build và khởi động lại backend nếu nó đang
chạy. Các tuyến nội bộ dùng hash URL để tải trực tiếp trang con vẫn mở được khi
refresh.

## Bảo mật và dữ liệu

- API dùng cookie `HttpOnly`, `SameSite=Lax`; request thay đổi dữ liệu qua cookie
  phải cùng origin. Cookie không được đọc bằng JavaScript.
- Trong Vite dev, proxy giữ frontend/API cùng host. Khi HTTPS kết thúc ở tunnel
  hoặc reverse proxy, backend đánh dấu cookie `Secure` khi nhận
  `X-Forwarded-Proto: https`; chỉ dùng header này từ proxy đáng tin cậy.
- Không lưu JWT/session, thông tin cá nhân hoặc dữ liệu demo trong
  `localStorage` hay bundle frontend.
- Ảnh được kiểm tra theo magic bytes, loại tệp và kích thước; ảnh upload tạm
  hết hạn sau 24 giờ nếu chưa gắn vào tin.
- Nội dung marketplace là dữ liệu người dùng. Giá niêm yết là giá chào; website
  không xử lý thanh toán, xác minh hàng hóa hay bảo đảm giao dịch.
- Không thêm `backend/.env`, `tuan.yaml`, `minh.yaml`, khóa/token hoặc dữ liệu
  tài khoản thật vào Git. `.gitignore` đã loại trừ các cấu hình này và storage.

## Kiểm tra

```powershell
npm run typecheck
npm run build
```

Kiểm thử API/SQL tích hợp marketplace chạy từ `backend/` theo hướng dẫn tại
[`backend/README.md`](../backend/README.md#ki%E1%BB%83m-th%E1%BB%AD).
