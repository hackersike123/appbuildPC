# Storefront PCBuild

- React/Vite là frontend marketplace riêng; không thay thư mục `web/` của Flutter.
- Chỉ gọi REST ở `/api/v1` và `/media`; dữ liệu tài khoản/tin đăng lấy từ SQL qua backend.
- Không đưa thông tin đăng nhập, token, cấu hình YAML hoặc dữ liệu cá nhân vào mã nguồn.
- Chạy `npm run typecheck` và `npm run build` trước khi cập nhật giao diện.
- API dev proxy mặc định tới `http://127.0.0.1:3000`; có thể đổi đích bằng `PCBUILD_API_URL`.
