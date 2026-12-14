# Báo cáo kiểm toán SQL và dữ liệu PCBuild

**Ngày kiểm tra:** 15/12/2026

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

### Đối chiếu giá bán lẻ tại Việt Nam ngày 14/12/2026

SQL hiện có 0 báo giá thị trường; 17 giá trong catalog vẫn trả về nhãn
`catalog_estimate`. Bảng dưới ghi lại giá trên trang bán lẻ khi kiểm tra, để
đánh giá độ lệch và tình trạng SKU. Đây là ảnh chụp từ từng cửa hàng, không phải
giá trung bình thị trường. Không tự chuyển trang báo “liên hệ kiểm tra”, hết
hàng hoặc sai biến thể thành báo giá hiện hành.

| ID | Giá ước tính trong SQL | Trang bán lẻ đối chiếu | Kết quả |
|---|---:|---|---|
| `cpu-7600` | 4.890.000đ | [Lê Phụng: 4.830.000đ](https://lephung.vn/san-pham/amd-ryzen-5-7600) | Gần khớp; trang cập nhật 01/12/2026 nhưng yêu cầu liên hệ kiểm tra hàng. |
| `cpu-7800x3d` | 8.990.000đ | [GEARVN: 11.990.000đ](https://gearvn.com/products/amd-ryzen-7-7800x3d) | Lệch 3.000.000đ; trang bán lẻ không ghi rõ tình trạng hàng trong nội dung đã đọc. |
| `gpu-4060` | 8.690.000đ | [Cường Tech: 8.690.000đ](https://cuongtech.vn/san-pham/vga-asus-dual-rtx-4060-oc-8gb) | Trang ghi còn hàng; tên khớp nhưng không nêu SKU cụ thể. |
| `gpu-4060-msi` | 8.490.000đ | [PCStore: 8.450.000đ](https://pcstore.vn/linh-kien/card-man-hinh-msi-rtx-4060-ventus-2x-black-8gb-oc-7631.html) | Gần khớp; trang có nút mua nhưng không xác nhận tồn kho, thời hạn bảo hành ghi 1 năm. |
| `gpu-4060-gigabyte` | 7.250.000đ | [Gearshop: 9.150.000đ](https://gearshop.vn/vga-gigabyte-rtx-4060-windforce-oc-8g) | Lệch 1.900.000đ; kết quả cửa hàng ghi còn hàng, nhưng bản ghi được lập chỉ mục cách khoảng hai tháng. |
| `gpu-3060-zotac` | 5.900.000đ | [365PC: Twin Edge 12GB 7.850.000đ](https://365pc.vn/card-man-hinh-zotac-rtx-3060-12g-gddr6-gaming-twin-edge-new-601-15.html) | Đúng model, 224,1 mm, PSU 600W; trang ghi còn hàng và bảo hành 36 tháng. |
| `mb-b650-aorus` | 5.290.000đ | [NPCShop: 6.899.000đ](https://npcshop.vn/amd-b650?brand=2&filter=409) | Lệch 1.609.000đ; đúng B650 AORUS Elite AX và trang ghi còn hàng tại TP.HCM. |
| `mb-b650m` | 3.690.000đ | [Lê Phụng: 3.590.000đ](https://lephung.vn/san-pham/mainboard-msi-b650m-gaming-plus-wifi) | Gần khớp; cùng model, trang cập nhật 14/12/2026 và ghi có sẵn. |
| `case-air-100` | 1.190.000đ | [KCCSHOP: Air 100 ARGB 1.250.000đ](https://kccshop.vn/case-montech/) | Gần khớp, trang ghi còn hàng; SQL chưa xác định ARGB hay Lite nên chưa thể coi là cùng biến thể. |
| `case-h5-flow` | 2.190.000đ | [Lê Phụng: H5 Flow 1.730.000đ](https://lephung.vn/danh-muc/case/nzxt) | Trang ghi VGA 365 mm, phù hợp thông số đời 2022, nhưng yêu cầu liên hệ kiểm tra hàng. |
| `cooler-ak400` | 790.000đ | [KCCSHOP: AK400 590.000đ](https://kccshop.vn/tan-nhiet-cpu-chinh-hang-deepcool-ak400/) | Trang ghi còn hàng nhưng thông tin cập nhật 18/10/2026, nên không xác nhận tồn kho hiện tại. |
| `psu-750` | 2.290.000đ | [Bảo An PC: MWE Gold 750 V2 2.590.000đ](https://baoanpc.com/psu-nguon-may-tinh/nguon-may-tinh-cooler-master-mwe-gold-750-v2-750w-80-plus-gold-mau-den-full-modular-pv405.html) | Đúng V2 full modular; trang ghi còn hàng, bảo hành 60 tháng. |
| `psu-650` | 1.790.000đ | [CellphoneS: Corsair RM650e](https://cellphones.com.vn/nguon-may-tinh-corsair-rm650e.html) | Trang báo hết hàng và không công bố giá; chưa xác minh được báo giá mới. |
| `ram-16-ddr5` | 1.190.000đ | [DN TECH: 16GB DDR5-5200, 1 thanh, 5.040.000đ](https://dntechstore.com/san-pham/ram-corsair-vengeance-16gb-1-x-16gb-ddr5-5200mhz-cmk16gx5m1b5200c40) | Chênh lớn; trang ghi còn hàng nhưng gọi giá là tham khảo. Catalog SQL chưa có tốc độ, SKU hoặc xác định một thanh. |
| `ram-32-ddr5` | 2.150.000đ | [Trí Việt: kit 2×16GB DDR5-5600 13.959.000đ](https://trivietpc.vn/ram-desktop-kingston-fury-beast-32gb-ddr5-kf556c40bbk2-32/) | Chênh lớn; trang ghi có sẵn SKU KF556C40BBK2-32. SQL chưa có SKU, bus hoặc cấu hình kit nên cần chốt biến thể trước khi sửa. |
| `ssd-nv2` | 1.590.000đ | [TechSpace: NV2 1TB 1.600.000đ](https://techspace.vn/o-cung-ssd-kingston-nv2-1tb-pcie-4-0-x4) | Gần khớp; trang ghi còn hàng, được cập nhật cách khoảng ba tuần. |
| `ssd-sn770` | 1.890.000đ | [GEARVN: SN770 1TB 2.190.000đ](https://gearvn.com/products/ssd-wd-black-sn770-1tb-m-2-nvme-pcie-gen4) | Lệch 300.000đ; trang ghi sản phẩm mới, có nút mua và giao/nhận tại cửa hàng. |

Các báo giá cửa hàng hiện được lưu riêng trong năm cột provenance của
`dbo.linh_kien`; 17 sản phẩm có URL/ngày kiểm tra, 16 có số tiền hiển thị được
trên trang. Giá gốc `dbo.linh_kien.gia` chưa bị thay đổi và API tiếp tục gắn
nhãn `catalog_estimate`; báo giá riêng lẻ không được ghi vào `gia_thi_truong`.
Tình trạng (`available`, `contact`, `out_of_stock`, `unknown`) và độ khớp SKU
được lưu cùng báo giá để người xem không nhầm một trang cửa hàng với giá khu vực.
Schema vẫn có 13 bảng vật lý và 30 view.

Backup trước cập nhật provenance được lưu tại
`/var/opt/mssql/data/PCBuildLocal_retail_reference_20261214T162120Z.bak`;
`RESTORE VERIFYONLY WITH CHECKSUM` thành công bằng tài khoản SQL quản trị.

Quyền SQL runtime cũng được thu hẹp: `pcbuild_app` rời `db_owner` và chỉ thuộc
`pcbuild_runtime`. Tài khoản vẫn đọc catalog/market và chạy các thao tác nghiệp
vụ cần thiết, nhưng không có `CONTROL`, `ALTER`, `CREATE ANY DATABASE` hoặc quyền
cập nhật trực tiếp giá/thông số catalog.

### Giới hạn còn lại

- Tên catalog RAM chưa chỉ rõ SKU, tốc độ, timing hoặc một thanh/kit; MWE Gold
  750 W chưa ghi revision. Khả năng tương thích DDR5 và công suất tổng được đối
  chiếu, nhưng không thể xác nhận cấu hình thanh RAM hay revision cụ thể.
- `Montech Air 100` chưa lưu biến thể ARGB/Lite; cần SKU thực tế để khẳng định
  đúng vỏ. Tên H5 Flow đã cố định đời 2022 theo thông số đang lưu.
- Giá cơ sở trong catalog chưa có nguồn xác nhận cho mọi món. Báo giá tham khảo
  là ảnh chụp của một cửa hàng, không phải giá trung bình hay lời khẳng định mọi
  thành phố đều bán ở mức đó. Một số trang cũ hoặc SKU chưa chốt cần kiểm tra lại.
- 45.525 bản ghi tham khảo được so hash và provenance đầy đủ, nhưng không thể
  mở lại từng URL của toàn bộ corpus để xác minh lại từng thông số. Tập này được
  giữ như tham khảo lịch sử, không làm nguồn dữ liệu thực tế có thẩm quyền.

## Kiểm thử sau cập nhật

- Backend `npm test`: 60/60 qua; các file backend thay đổi đã qua `node --check`.
- `npm run test:sql-integration`: qua với SQL Server thật; truy vấn 45.525 tham
  khảo, 2.000 SFT và 17 sản phẩm. Lời gọi suy luận được mock trong kiểm thử này.
- `npm run test:marketplace-integration`: qua với SQL runtime giới hạn quyền;
  đã kiểm tra thêm chat thật qua backend tới LM Studio và dữ liệu kiểm thử được dọn.
- SQL sau kiểm tra: 13 bảng, 30 view, 17 sản phẩm; không có hàng giá thị trường,
  khóa ngoại lỗi, lỗi CHECK, JSON sai định dạng hoặc dữ liệu tích hợp còn sót.
- Backend API trả HTTP 200 qua ngrok; API đọc 17 sản phẩm và metadata báo giá.
  LM Studio liệt kê model cấu hình và trả kết quả suy luận trực tiếp.
- `flutter analyze`, `flutter test` (23 bài) và `flutter build web`: qua.
  APK Android debug dùng URL ngrok đã build, cài và mở trên Redmi K70 Pro
  (Android 16/API 36). Đăng ký tài khoản tổng hợp qua ứng dụng thành công;
  màn hình chính lấy dữ liệu thị trường theo Hà Nội, danh sách CPU nhận dữ liệu
  từ API/SQL, và thẻ CPU hiển thị biểu tượng đúng loại linh kiện. Đã thấy
  `/api/v1/auth/register` trả 201, `/api/v1/products` và các lần đọc khu vực,
  giá thị trường, build, thông báo trả 200 trong lịch sử ngrok. Hai tài khoản
  tổng hợp `.invalid` dùng cho smoke test đã được xóa; kiểm tra sau xóa cho thấy
  0 user, hội thoại, build, sự kiện và lượt quét còn lại cho hai ID đó.
- Sau khi làm mới ADB, chỉ Redmi K70 Pro xuất hiện; `adb mdns services` cũng
  không phát hiện máy Android thứ hai, nên chưa thể kết luận app chạy trên máy
  thứ hai. Không cấp quyền vị trí trong lần test này; khu vực được chọn thủ công.
- Kết nối SSH bằng khóa từ laptop tới máy chủ Linux chạy thành công ở chế độ
  `BatchMode`; khóa riêng và thông tin xác thực không được thêm vào kho mã.
- Cửa hàng web: `npm run typecheck` và `npm run build`: qua.
