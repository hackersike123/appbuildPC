# Báo cáo kiểm toán SQL và dữ liệu PCBuild

**Ngày kiểm tra:** 14/12/2026

**Cơ sở dữ liệu:** `PCBuildLocal` trên SQL Server `sql2025`

**Phạm vi:** quyền SQL, cấu trúc compact, tính toàn vẹn dữ liệu, corpus AI và
catalog 17 linh kiện. Không đọc hoặc ghi thông tin tài khoản thật ra log/tài liệu.

## Kết quả quyền truy cập và backup

- SSH tới máy SQL hoạt động; SQL Server chạy trong container `sql2025`.
- Login ứng dụng `pcbuild_app` thiếu `CREATE ANY DATABASE`, quyền cần để chạy
  `RESTORE VERIFYONLY`. Quyền này được cấp tạm bằng tài khoản quản trị, backup
  được xác minh với `CHECKSUM`, rồi quyền được thu hồi. Kiểm tra cuối cho thấy
  trạng thái quyền của `pcbuild_app` là `NONE`.
- Đã tạo backup `COPY_ONLY`, nén, checksum sau khi sửa dữ liệu; SQL Server trả
  về kết quả backup hợp lệ khi chạy `RESTORE VERIFYONLY ... WITH CHECKSUM`.
  Đây là kiểm tra backup và checksum, chưa phải diễn tập khôi phục database.
- Không đưa mật khẩu SQL, khóa SSH, `.env` hoặc file backup vào Git.

## Giảm dữ liệu và cấu trúc

- Giữ 13 bảng vật lý và 30 view tương thích. Database đã được compact từ 22
  bảng trước đó. Không gộp thêm bảng vì ảnh tải tạm, đề nghị giao dịch, báo cáo
  điều phối và tương tác có quan hệ, quyền truy cập và thời hạn khác nhau; gộp
  chúng sẽ làm mất khóa ngoại hoặc buộc API đọc/ghi JSON thay cho dữ liệu có
  kiểm tra.
- Xóa 136 dòng giá không có nguồn xác minh: cả 51 giá “hiện tại” khớp phép nhân
  cố định từ giá catalog theo khu vực; 85 ảnh chụp lịch sử không có nguồn giá
  theo từng dòng. Trong đó 34 dòng Đà Nẵng khớp hai ngày do fixture demo tạo;
  51 dòng còn lại cũng không có provenance để xác nhận là báo giá thật. Bảng
  `gia_thi_truong` hiện có 0 dòng. Khi chưa có báo giá có nguồn, API dùng giá
  catalog với nhãn **ước tính**.
- Bộ nạp demo không còn tạo giá hoặc lịch sử giá giả.

## Kiểm tra toàn vẹn

| Hạng mục | Kết quả |
|---|---:|
| Bảng vật lý / view | 13 / 30 |
| Khóa ngoại bật và tin cậy | 15 |
| Khóa ngoại lỗi hoặc chưa tin cậy | 0 |
| Check constraint lỗi hoặc chưa tin cậy | 0 |
| Bảng `pcbuild_precompact_*` còn sót | 0 |
| JSON sai định dạng ở tài khoản, build, quét, AI, nội dung, đề nghị, báo cáo | 0 |
| Build, ứng viên quét, tin nhắn, đề nghị, báo cáo hoặc tương tác mồ côi | 0 |
| Giá <= 0 hoặc giá trước âm | 0 |

Các hàng người dùng được kiểm tra về khóa và định dạng, không được dùng làm
nguồn chuẩn để xác minh sự thật bên ngoài. Nội dung riêng của tài khoản không
được đưa vào báo cáo.

## Corpus tham khảo và SFT

- 45.525 bản ghi tham khảo khớp manifest và hash nguồn: 45.428 dòng từ
  `docyx/pc-part-dataset`, 97 dòng từ `iBlessi/pc-builder-parts`.
- 2.000 mẫu SFT khớp đầy đủ câu hỏi, câu trả lời, thứ tự và nguồn với file nguồn.
  Hash SQL ban đầu của cả 2.000 dòng bị cũ; đã tính lại theo importer hiện tại
  và xác minh sau cập nhật: 0 hash sai.
- Hash chứng minh dữ liệu SQL khớp ảnh chụp nguồn; nó không chứng minh từng
  thông số còn đúng với phiên bản sản phẩm hoặc ngày hiện tại. Backend chỉ dùng
  bản ghi `reference` làm ngữ cảnh; catalog, giá và tương thích vận hành vẫn lấy
  từ SQL catalog.

## Đối chiếu catalog với tài liệu hãng

Đã đối chiếu 17 dòng catalog với tài liệu nhà sản xuất. Các sửa trực tiếp:

- `gpu-4060-gigabyte`: chiều dài 201 mm → **192 mm** theo Gigabyte.
- `mb-b650m`: bổ sung “WiFi” để khớp tên model MSI chính thức.
- `case-h5-flow`: ghi rõ **H5 Flow (2022)** vì mức hở GPU 365 mm thuộc đời 2022;
  H5 Flow đời 2024 dùng thông số khác.
- Cập nhật URL brochure ZOTAC RTX 3060 đúng biến thể tài liệu hãng.

| ID | Đối chiếu thông số | Nguồn hãng |
|---|---|---|
| `cpu-7600` | Ryzen 5 7600, AM5, TDP 65 W | [AMD Ryzen 5 7600](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html) |
| `cpu-7800x3d` | Ryzen 7 7800X3D, AM5, TDP 120 W | [AMD Ryzen 7 7800X3D](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800x3d.html) |
| `gpu-3060-zotac` | Twin Edge 12 GB, dài 224,1 mm, 170 W, PSU 600 W | [ZOTAC RTX 3060 Twin Edge](https://www.zotac.com/download/mediadrivers/External/GraphicsCard/3060/Brochure/ZT-A30600E2-10M-brochure.pdf) |
| `gpu-4060` | ASUS Dual RTX 4060 OC 8 GB, dài 227,2 mm, PSU 550 W | [ASUS Dual RTX 4060](https://www.asus.com/vn/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g/techspec/) |
| `gpu-4060-gigabyte` | Windforce OC 8 GB, dài 192 mm, PSU 450 W | [Gigabyte RTX 4060 Windforce OC](https://www.gigabyte.com/Graphics-Card/GV-N4060WF2OC-8GD/sp) |
| `gpu-4060-msi` | Ventus 2X Black OC, dài 199 mm, PSU 550 W | [MSI RTX 4060 Ventus](https://storage-asset.msi.com/datasheet/vga/global/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC.pdf) |
| `mb-b650m` | B650M Gaming Plus WiFi, AM5, DDR5, mATX | [MSI B650M Gaming Plus WiFi](https://www.msi.com/Motherboard/B650M-GAMING-PLUS-WIFI/Specification) |
| `mb-b650-aorus` | B650 AORUS Elite AX, AM5, DDR5, ATX | [Gigabyte B650 AORUS Elite AX](https://www.gigabyte.com/Motherboard/B650-AORUS-ELITE-AX-rev-12/sp) |
| `case-air-100` | AIR 100, mATX, GPU tối đa khoảng 330 mm | [MONTECH AIR 100 ARGB](https://www.montechpc.com/air-100-argb) |
| `case-h5-flow` | H5 Flow đời 2022, ATX/mATX, GPU tối đa 365 mm khi không lắp quạt/radiator phía trước | [NZXT H5 (2022)](https://support.nzxt.com/hc/en-us/articles/37734705208347-H5-2022-Series-Specs) |
| `cooler-ak400` | DeepCool AK400 hỗ trợ AM5 | [DeepCool AK400](https://www.deepcool.com/products/Cooling/cpuaircoolers/AK400-Performance-CPU-Cooler-1700-AM5/2021/15222.shtml) |
| `psu-650` | Corsair RM650e, công suất tổng 650 W | [Corsair RM650e](https://www.corsair.com/ca/en/explorer/diy-builder/power-supply-units/corsair-rme-series-2025/) |
| `psu-750` | Cooler Master MWE Gold 750 V2, công suất 750 W | [Cooler Master MWE Gold 750 V2](https://www.coolermaster.com/en-global/products/mwe-gold-750-v2-full-modular.html) |
| `ram-16-ddr5` | Corsair Vengeance DDR5 16 GB; catalog chưa ghi SKU/tốc độ/số thanh | [Corsair Vengeance 16 GB DDR5](https://www.corsair.com/ww/en/p/memory/cmk16gx5m1b5200z40/vengeance-16gb-1x16gb-ddr5-dram-5200mts-cl40-amd-expo-%26-intel-xmp-memory-kit-cmk16gx5m1b5200z40) |
| `ram-32-ddr5` | Kingston FURY Beast DDR5 32 GB; catalog chưa ghi SKU/tốc độ/số thanh | [Kingston FURY Beast DDR5](https://www.kingston.com/en/memory/gaming/kingston-fury-beast-ddr5-memory) |
| `ssd-nv2` | Kingston NV2 1 TB, M.2 2280, PCIe 4.0 x4 | [Kingston NV2](https://www.kingston.com/datasheets/snv2s_en.pdf) |
| `ssd-sn770` | WD_BLACK SN770 1 TB, PCIe Gen4 | [WD_BLACK SN770](https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-black-ssd/product-brief-wd-black-sn770-nvme-ssd.pdf) |

### Giới hạn còn lại

- Tên catalog RAM chưa chỉ rõ SKU, tốc độ, timing hoặc một thanh/kit; MWE Gold
  750 W chưa ghi revision. Khả năng tương thích DDR5 và công suất tổng được đối
  chiếu, nhưng không thể xác nhận cấu hình thanh RAM hay revision cụ thể.
- `Montech Air 100` chưa lưu biến thể ARGB/Lite; cần SKU thực tế để khẳng định
  đúng vỏ. Tên H5 Flow đã cố định đời 2022 theo thông số đang lưu.
- Giá cơ sở trong catalog không có link nhà bán/ngày khảo sát cho từng món nên
  chỉ giữ nhãn ước tính. Không thể khẳng định đây là giá bán hôm nay. Không có
  báo giá hiện hành đáng tin cho mọi mặt hàng và mọi thành phố trong lượt kiểm
  tra này.
- 45.525 bản ghi tham khảo được so hash và provenance đầy đủ, nhưng không thể
  mở lại từng URL của toàn bộ corpus để xác minh lại từng thông số. Tập này được
  giữ như tham khảo lịch sử, không làm nguồn dữ liệu thực tế có thẩm quyền.

## Kiểm thử sau cập nhật

- `npm test`: 57/57 qua.
- `node --check server.js`, `node --check seed_demo_data.js`,
  `node --check kho_sql/ket_noi.js`: qua.
- `npm run test:sql-integration`: qua với SQL Server thật; truy vấn 45.525 tham
  khảo và 2.000 SFT. Lời gọi suy luận LM Studio được mock trong bài kiểm thử.
- `npm run test:marketplace-integration`: qua; dữ liệu tích hợp tự dọn.
- Backend đọc lại 17 sản phẩm qua truy vấn catalog; cả 17 đều được gắn
  `catalog_estimate`, và chiều dài Gigabyte RTX 4060 trả về 192 mm.
