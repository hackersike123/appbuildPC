# Báo cáo kiểm toán SQL và dữ liệu PCBuild

**Ngày kiểm tra:** 15/12/2026

**Cơ sở dữ liệu:** `PCBuildLocal` trên SQL Server `sql2025`

**Phạm vi:** quyền SQL, cấu trúc compact, tính toàn vẹn dữ liệu, tương thích
build đã lưu, corpus AI và catalog 17 linh kiện. Không đọc hoặc ghi thông tin
tài khoản thật ra log/tài liệu.

**Trạng thái hiện tại:** `PCBuildLocal` có 13 bảng nghiệp vụ, 30 view, 15 khóa
ngoại tin cậy; không còn object diagram của SSMS. `du_lieu_ai` có 8 ví dụ được
duyệt, 0 dòng tham khảo và 0 mẫu huấn luyện. Các mốc cũ phía dưới ghi lại trạng
thái trước những lần xóa; phần cập nhật mới nhất ở cuối báo cáo là nguồn chuẩn
cho hiện trạng.

## Kết quả quyền truy cập và backup

- SSH tới máy SQL hoạt động; SQL Server chạy trong container `sql2025`.
- Login ứng dụng `pcbuild_app` hiện chỉ có quyền server-level `CONNECT SQL`,
  không thuộc `sysadmin`/`serveradmin` và không có `CREATE ANY DATABASE`. Trong
  `PCBuildLocal`, login thuộc `pcbuild_runtime`, không thuộc `db_owner` hay
  `db_datawriter`; các bài kiểm thử nghiệp vụ xác nhận quyền runtime đang đủ.
  Quyền quản trị tạm dùng cho lần kiểm tra backup trước đã được thu hồi.
- Backup và `RESTORE VERIFYONLY` được chạy bằng SQL admin qua SSH; ứng dụng
  không cần quyền quản trị đó. Backup được xác minh bằng `CHECKSUM`, chưa phải
  diễn tập khôi phục database.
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

Kiểm tra chỉ đọc cả 16 build đã lưu bằng cùng hàm tương thích của backend và
catalog SQL: 0 JSON/shape lỗi, 0 mã linh kiện thiếu hoặc sai loại trong 46 linh
kiện đã chọn, 0 cấu hình không tương thích và 0 cảnh báo. Có 4 cấu hình đủ dữ
liệu để kết luận tương thích; 11 cấu hình còn dưới 6 loại linh kiện nên ở trạng
thái `partial`, 1 cấu hình khác đã chọn từ 6 loại nhưng chưa có tản nhiệt nên
tiêu chí `COOLER_SOCKET` chưa kiểm tra được. `partial` không được tính là đã xác
nhận tương thích toàn bộ.

## Corpus tham khảo và SFT ngoại tuyến

- Các tệp ngoại tuyến giữ 45.525 bản tham khảo và 2.000 mẫu SFT; manifest cùng
  hash khớp snapshot nguồn. SQL runtime hiện không lưu hai corpus này; chỉ còn 8
  ví dụ hướng dẫn đã duyệt. `test:sql-integration` xác nhận 0 dòng `reference`,
  0 dòng `training`, và so sánh 8 ví dụ runtime với nguồn.
- Hash chứng minh tệp khớp snapshot đã ghim, không chứng minh thông số từng món
  còn đúng với phiên bản sản phẩm hoặc ngày hiện tại. Catalog và giá vận hành
  vẫn lấy từ SQL; model không dùng corpus tham khảo cũ làm dữ liệu trực tiếp.
- Cả 45.525 dòng đều có URL nguồn; 45.428 URL của `docyx/pc-part-dataset` trỏ
  về GitHub/dataset, 97 URL còn lại trỏ tới Newegg hoặc trang hãng. Đây là nguồn
  provenance, không phải xác nhận live cho từng linh kiện. Việc đối chiếu hãng
  và cửa hàng hiện tại trong báo cáo áp dụng riêng cho 17 sản phẩm catalog.
- README upstream mô tả `docyx/pc-part-dataset` là dữ liệu được scrape từ
  PCPartPicker, có 66.778 mục và lần cập nhật cuối 23/07/2025. Tệp ngoại tuyến
  giữ snapshot đã ghim cùng ngày, lọc còn 45.428 dòng; URL provenance ở các
  dòng này trỏ về repository, không phải trang hãng riêng cho từng mặt hàng.
  Đây là dữ liệu lịch sử, không phải giá trị hiện hành ngoài thị trường.
  [README nguồn](https://github.com/docyx/pc-part-dataset#readme).
- Quét đủ 45.428 dòng PCPartPicker trong JSONL đã nạp: không dòng nào có URL
  HTTP trong thông số hoặc trường `url`/`source`/`link`; 45.428 provenance đều
  dùng cùng URL repository. Điều này xác nhận không có liên kết sản phẩm riêng
  để kiểm tra tự động từng model; hash chỉ xác nhận khớp snapshot đã ghim.
- Đối chiếu phụ với snapshot `Doshiba/pcpartpicker-parts-dataset`, commit
  `06c3b6a71867b57f018354a0258ef4214072579a` (12/05/2026), SHA-256
  `5e7c8a602951e085a298dc9fc0df72fce3bd190299e16bf7c13ea951d9d1d509`: 42.854
  dòng có cùng nhóm và tên với ít nhất một mục trong snapshot phụ; 17.793 dòng
  có tên duy nhất, còn 25.061 dòng có từ hai ứng viên trùng tên trở lên. 2.574
  dòng không ghép được, gồm toàn bộ 2.537 quạt case vì snapshot phụ không có
  nhóm này và 37 dòng còn lại. Snapshot phụ cũng là dữ liệu cộng đồng scrape từ
  PCPartPicker, không phải nguồn hãng; chủ dataset cảnh báo có thể lỗi parse,
  thiếu hoặc cũ. Kết quả chỉ giúp tìm ứng viên/URL để kiểm tra tiếp, không được
  dùng làm xác nhận sự thật. [Dataset phụ](https://huggingface.co/datasets/Doshiba/pcpartpicker-parts-dataset).
- Trước khi corpus bị xóa khỏi runtime, hậu kiểm 7.895 dòng PCPartPicker khi đó
  còn trong SQL, ghép chính xác theo nhóm và tên với cùng snapshot phụ: 3.153
  dòng có một ứng viên và URL trang sản
  phẩm PCPartPicker; 4.205 dòng có từ hai ứng viên tên trùng; 532 quạt case không
  có nhóm tương ứng trong snapshot phụ; 5 dòng còn lại không ghép được. Đây chỉ là
  khả năng tìm trang ứng viên, không phải xác nhận của hãng và không giải quyết
  các tên trùng.
- Trong 860 bo mạch chủ ghép được duy nhất theo nhóm/tên, có 19 giá trị
  `max_memory` khác snapshot phụ. Cả 19 đều được phủ bởi hiệu chỉnh runtime đã
  kiểm tra riêng với URL hãng; kiểm tra chương trình xác nhận 19/19 có ghi chú
  hiệu chỉnh, không còn trường hợp bỏ sót. Snapshot tham khảo và hash SQL vẫn
  được giữ nguyên; truy vấn tham khảo phải nêu rõ đây là ảnh chụp lịch sử.
- Xác minh trực tiếp một sai số do bước đối chiếu phụ phát hiện: bản ghi GPU
  `MAXSUN iCraft`/`Arc B580` trong snapshot 2025 ghi `length: 241`, trong khi
  trang hãng MAXSUN cho model `Intel Arc B580 iCraft 12G` ghi kích thước
  `315 × 128 × 44 mm`. Snapshot/hash SQL được giữ nguyên; prompt AI hiện đánh
  dấu 241 mm là sai và yêu cầu dùng 315 mm khi kiểm tra khoảng hở case.
  [Thông số hãng MAXSUN](https://www.maxsun.com.cn/2024/1204/6346.html).
- Đối chiếu hãng trực tiếp phát hiện thêm bốn trường cũ cần ghi đè khi tư vấn
  hiện hành: ASRock B450 Steel Legend trong snapshot ghi 64 GB, hãng ghi 128 GB;
  ASRock Z790 Nova WiFi ghi 192 GB, hãng ghi 256 GB; ASUS B850M MAX GAMING WIFI
  ghi `ATX`, hãng ghi `mATX 24,4 × 24,4 cm`; Antec C8 Curve Wood ghi `ATX Mid
  Tower`, hãng phân loại `Full Tower` và hỗ trợ E-ATX tối đa 280 mm. SQL vẫn giữ
  nguyên ảnh chụp/hash năm 2025; prompt runtime đánh dấu các trường này và nêu
  thông số hãng hiện hành. Nguồn: [ASRock B450 Steel Legend](https://www.asrock.com/MB/AMD/B450%20Steel%20Legend/index.asp),
  [ASRock Z790 Nova WiFi](https://asrock.com/mb/overview.asp?Model=Z790+Nova+WiFi),
  [ASUS B850M MAX GAMING WIFI](https://www.asus.com/uk/motherboards-components/motherboards/others/b850m-max-gaming-wifi/techspec/) và
  [Antec C8 Curve Wood](https://www.antec.com/product/case/c8-curve-wood).
- Đối chiếu bổ sung trang Gigabyte hiện hành cho B650 AORUS ELITE AX: snapshot
  ghi 192 GB, còn hãng ghi 256 GB cho rev. 1.0/1.1 và rev. 1.2. Vì snapshot
  không lưu revision phần cứng, prompt nêu giới hạn này và yêu cầu xác định
  revision trước khi kết luận cho bo mạch cụ thể. Nguồn hãng: [rev. 1.0/1.1](https://www.gigabyte.com/se/Motherboard/B650-AORUS-ELITE-AX-rev-10-11/sp),
  [rev. 1.2](https://www.gigabyte.com/Motherboard/B650-AORUS-ELITE-AX-rev-12/sp).
- Tái chạy đối chiếu `max_memory` từ JSONL nguồn PCPartPicker đã ghim với
  snapshot phụ PCPartPicker SHA-256
  `5e7c8a602951e085a298dc9fc0df72fce3bd190299e16bf7c13ea951d9d1d509`, đổi giá
  trị sang số GB trước khi so sánh và ghép duy nhất theo nhóm + tên không phân
  biệt hoa/thường: 4.937 cặp khớp duy nhất, 18 nhóm trùng tên bị loại, 100 sai
  khác số học (84: 192→256; 11: 96→128; 3: 64→128; 1: 256→128; 1: 128→256 GB).
  Kết quả sửa lại con số 4.927/97 ở lần chạy trước. Đây chỉ là danh sách nghi
  vấn từ dữ liệu scrape, không phải kết luận sự thật.
- Đã đối chiếu đủ 100 sai khác với trang thông số/tài liệu hãng theo model.
  97 trường hợp là sai số trong snapshot 2025: ASRock 17, ASUS 21, Gigabyte
  33, MSI 23 và BIOSTAR 3. Ba ứng viên còn lại là báo động giả: ASUS ROG STRIX
  Z790-I, MSI MPG Z790 CARBON WIFI và MSI Z790 GAMING PLUS WIFI; giá trị trong
  snapshot nguồn 2025 trùng thông số hãng được đối chiếu ngày 15/12/2026. Nguồn:
  [ASUS ROG STRIX Z790-I](https://rog.asus.com/motherboards/rog-strix/rog-strix-z790-i-gaming-wifi-model/spec/),
  [MSI MPG Z790 CARBON WIFI](https://www.msi.com/Motherboard/MPG-Z790-CARBON-WIFI/Specification) và
  [MSI Z790 GAMING PLUS WIFI](https://www.msi.com/Motherboard/Z790-GAMING-PLUS-WIFI/Specification).
- Runtime có 98 ghi đè thông số đã kiểm tra (97 trường hợp ở trên và riêng
  Gigabyte B650 AORUS ELITE AX, đã ghi nhận trước đó) trong
  `backend/dich_vu/thong_so_hang.js`. Mỗi ghi đè chỉ chạy với đúng dataset và
  commit nguồn `c52a04ca9465c83997ed335f7767b09a2005dd26`, chỉ khi giá trị cũ
  khớp; prompt kèm URL hãng tương ứng. Bản ghi SQL và hash nguồn không bị sửa.
  Prompt yêu cầu xác minh revision, BIOS, CPU và QVL trước khi đảm bảo một kit
  RAM cụ thể. BIOSTAR B650MT có khác biệt giữa hướng dẫn cũ (96 GB) và trang
  thông số hiện hành (128 GB), nên ghi rõ cần xác minh BIOS/QVL; MSI B450
  TOMAHAWK nêu điều kiện BIOS dựa trên ComboPI 1.0.0.3 trở lên. Gigabyte B650
  AORUS ELITE AX có hai link hãng cho rev. 1.0/1.1 và rev. 1.2 vì snapshot
  không chứa PCB revision.
- Đối chiếu thêm các trường GPU/case có sai khác trong so sánh exact-name: XFX
  Mercury RX 9070 XT khớp mã `RX-97TMERCB9`; snapshot ghi base/boost 1870/3100
  MHz, nhưng trang XFX cho đúng mã ghi base/game/boost 1660/2400/2970 MHz.
  Prompt runtime đã sửa cách diễn giải xung của model này; không áp dụng 3100 MHz
  của biến thể OC.
- Antec FLUX SE trong snapshot ghi side panel kính; trang hãng hiện ghi cả hai
  mặt bên là tấm cách âm. SilverStone RM52 bị phân loại `ATX Full Tower`, trong
  khi tài liệu SilverStone xác định đây là chassis rackmount 5U và nêu cấu hình
  khay ổ gắn với PSU SFX. Prompt runtime giữ các giới hạn trên khi trả lời.
- CiT Range màu đen bị ghi `ATX Mid Tower`; nhiều listing khớp MPN
  `CIT-RANGE-B`/EAN `5055492414359` ghi vỏ Micro-ATX, hỗ trợ main Micro-ATX và
  Mini-ITX. Vì nguồn đối chiếu là listing bán lẻ chứ không phải trang hãng, báo
  cáo ghi rõ loại nguồn; prompt yêu cầu xác minh mã vỏ và không xác nhận main ATX.
  Nguồn: [CiT Range tại PC Belfast](https://www.pcbelfast.co.uk/product/cit-range-black-matx-gaming-case-with-tempered-glass-front-and-side-panels-with-3-x-cit-celsius-dual-ring-infinity-fans-bundled/),
  [CiT Range tại CCL](https://www.cclonline.com/cit-range-b-cit-range-mid-tower-gaming-case-black-502430/),
  [Antec FLUX SE](https://www.antec.com/product/case/flux-se),
  [tài liệu SilverStone RM52](https://gzhls.at/blob/ldb/8/2/f/a/931996b4b944c6a5d37b47eaa36d94566444.pdf) và
  [XFX RX-97TMERCB9](https://www.xfxforce.com/shop/xfx-mercury-amd-radeon-rx-9070xt-gaming-edition?pn=RX-97TMERCB9).
- Kiểm tra HEAD ngày 15/12/2026 cho đủ 97 URL trong nhóm iBlessi: 33 trang hãng
  trả HTTP 200; 56 URL Newegg và 7 URL G.Skill bị HTTP 403; 1 URL `pg.asrock.com`
  lỗi HTTP/2. 403 có thể do chống bot, không chứng minh URL/sản phẩm đã mất.
  Đây chỉ là khả năng truy cập link, không xác minh nội dung trang, thông số,
  tồn kho hay giá. Những giá trị này vẫn được giữ là snapshot lịch sử.
- Đối chiếu chỉ đọc với tệp iBlessi tại commit
  [`3daf3d0d6d0bb90c54f94364980d2115a894aea9`](https://huggingface.co/datasets/iBlessi/pc-builder-parts-2026/resolve/3daf3d0d6d0bb90c54f94364980d2115a894aea9/pc-builder-parts.json):
  tệp có 126 mục, 125 mục qua điều kiện URL nguồn HTTP(S), 1 mục bị loại do thiếu
  URL. SQL đang giữ 97 mục của commit cũ
  `bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304`; 77 ID chung khớp chính xác tên,
  nhóm, thông số, URL và ngày xác minh; không có khác biệt thông số trong nhóm
  chung. Có 20 ID cũ không còn trong tệp mới và 48 ID mới chưa có trong SQL.
  Ngày `last_verified` của tệp mới trải từ 09/06 đến 02/10/2026. Hai bộ dữ liệu
  đều là tham khảo tĩnh, không được coi là danh mục hiện hành; corpus đã ghim
  trong SQL được giữ nguyên, không tự thay các sản phẩm catalog theo nguồn này.
- Đối chiếu riêng bản ghi `Fractal Design Ridge (Black)` trong snapshot iBlessi
  SQL: `max_gpu_length_mm` là 325 nhưng không lưu điều kiện đi kèm. Tài liệu
  hãng xác nhận mức này áp dụng khi lắp SSD 2,5 inch; khi không lắp SSD, giới
  hạn là 335 mm, và SSD làm giảm khoảng hở GPU theo độ dày ổ. Vì vậy 325 mm là
  mức đúng trong cấu hình có SSD nhưng thiếu ngữ cảnh nếu đọc như giới hạn tối
  đa chung. Giữ snapshot cũ nguyên vẹn để bảo toàn commit/hash; không dùng dòng
  này làm thông số hiện hành hoặc khẳng định vô điều kiện. [Product Sheet chính
  thức](https://assets.fractal-design.com/files/uxzbxy2o/production/0a886c56e7ba1f672acf612d4687aa3ee67328db.pdf),
  [hướng dẫn GPU của Fractal](https://support.fractal-design.com/support/solutions/articles/4000188962-ridge-gpu-installation-information).
- Đối chiếu thêm 11 bản ghi mainboard iBlessi với trang hãng: 10 dòng khớp các
  trường socket, chipset, kích cỡ, RAM, số khe M.2 và PCIe. Riêng `ASUS ROG
  Strix B650-A Gaming WiFi` ghi `pcie_gen: Gen4`, đúng với khe mở rộng x16
  chính; hãng đồng thời ghi M.2_1 hỗ trợ PCIe Gen5 khi dùng Ryzen 9000/7000.
  Trường đơn `pcie_gen` không phân biệt loại khe hay điều kiện CPU nên thiếu
  ngữ cảnh nếu hiểu là mức tối đa của mọi khe trên bo mạch. Giữ nguyên snapshot
  lịch sử và không diễn giải trường này vượt quá phạm vi khe x16. Các trang hãng
  được đối chiếu: [ASRock A620AM-X](https://www.asrock.com/mb/AMD/A620AM-X/index.asp),
  [ASRock B860 Pro RS](https://www.asrock.com/mb/Intel/B860%20Pro%20RS/index.asp),
  [ASRock B860I WiFi](https://www.asrock.com/mb/Intel/B860I%20WiFi/index.asp),
  [ASRock B860M-X Gen5 WiFi](https://www.asrock.com/mb/Intel/B860M-X%20Gen5%20WiFi/index.asp),
  [ASUS Prime B860-PLUS WiFi-CSM](https://www.asus.com/motherboards-components/motherboards/prime/prime-b860-plus-wifi-csm/techspec/),
  [ASUS Prime Z890-P WiFi](https://www.asus.com/motherboards-components/motherboards/prime/prime-z890-p-wifi/techspec/),
  [ROG Strix B650-A](https://rog.asus.com/motherboards/rog-strix/rog-strix-b650-a-gaming-wifi-model/spec/),
  [ROG Strix B850-I](https://rog.asus.com/motherboards/rog-strix/rog-strix-b850-i-gaming-wifi/spec/),
  [ROG Strix B860-I](https://rog.asus.com/motherboards/rog-strix/rog-strix-b860-i-gaming-wifi/spec/),
  [TUF Gaming B850-PLUS](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b850-plus-wifi/techspec/) và
  [TUF Gaming X870-PLUS](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-x870-plus-wifi/techspec/).
- Đối chiếu tiếp 11 bản ghi RAM iBlessi theo SKU với Corsair (3), G.Skill (7)
  và TeamGroup (1): dung lượng, số thanh, DDR5, tốc độ định mức và CAS khớp
  trang hãng. Tốc độ trên các trang Corsair/G.Skill được ghi là “up to” và cần
  profile XMP/EXPO hoặc điều chỉnh BIOS; trường `speed_mtps` của snapshot không
  lưu điều kiện này, nên chỉ được hiểu là tốc độ định mức của kit, không phải
  mức bảo đảm trên mọi CPU/mainboard. Ví dụ: [Corsair Vengeance 16GB](https://www.corsair.com/us/en/p/memory/cmk16gx5m2e6000z36/vengeance-16gb-2x8gb-ddr5-dram-6000mts-cl36-memory-kit-grey-cmk16gx5m2e6000z36),
  [G.Skill Trident Z5 CK RGB 48GB](https://www.gskill.com/specification/165/437/1730699700/F5-8200C4052G24GX2-TZ5CRK-Specification) và
  [TeamGroup Delta RGB 32GB](https://www.teamgroupinc.com/en/product-detail/memory/T-FORCE/delta-rgb-ddr5-black/delta-rgb-ddr5-black-FF3D532G6000HC30DC01/).
- Đối chiếu trường CPU trong 24 bản ghi iBlessi với trang hãng và tài liệu Intel:
  15 dòng AMD dùng cùng một danh sách chipset, có `A620A` nhưng thiếu `B650E`.
  Trang AMD cho [Ryzen 5 7600](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html)
  và [Ryzen 9 9950X3D2](https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-9-9950x3d2-dual-edition.html)
  liệt kê `A620`, `B650E` cùng các chipset AM5 còn lại; không liệt kê `A620A`.
  Cần kiểm tra khả năng hỗ trợ theo model bo mạch và BIOS cụ thể, không coi mảng
  snapshot này là danh sách đầy đủ/chính thức. Các thông số CPU 7600 (6/12,
  boost 5,1 GHz, 65 W) và 9950X3D2 (16/32, boost 5,6 GHz, 200 W) khớp trang AMD.
- Bốn CPU Intel thế hệ 14 chỉ ghi `Z790`/`B760`, trong khi Intel xác nhận dòng
  này dùng được bo mạch chipset Intel 600 hoặc 700; bo mạch có thể cần cập nhật
  BIOS. Bốn dòng cũng chỉ ghi `ram_type: DDR5`, dù CPU hỗ trợ DDR5 và DDR4;
  bo mạch cụ thể quyết định loại RAM lắp được. [Tài liệu tương thích Intel](https://www.intel.com/content/www/us/en/support/articles/000092149/processors.html)
  và [thông số i7-14700K](https://www.intel.com/content/www/us/en/products/sku/236783/intel-core-i7-processor-14700k-33m-cache-up-to-5-60-ghz/specifications.html)
  xác nhận các điều kiện này.
- Trường `tdp_w` của 9 CPU Intel trộn hai đại lượng: 7 dòng lưu đúng mức
  Maximum Turbo Power (253 W ở i7/i9 thế hệ 14; 159/250 W ở Core Ultra
  245KF/265KF/285K), còn hai dòng Core Ultra 225/225F lưu Processor Base Power
  65 W, trong khi Maximum Turbo Power là 121 W. Intel công bố riêng hai trường
  này; ví dụ [i7-14700K](https://www.intel.com/content/www/us/en/products/sku/236783/intel-core-i7-processor-14700k-33m-cache-up-to-5-60-ghz/specifications.html),
  [Core Ultra 5 245KF](https://www.intel.com/content/www/us/en/products/sku/241066/intel-core-ultra-5-processor-245kf-24m-cache-up-to-5-20-ghz/specifications.html)
  và [Core Ultra 9 285K](https://www.intel.com/content/www/us/en/products/sku/241060/intel-core-ultra-9-processor-285k-36m-cache-up-to-5-70-ghz/specifications.html).
  Vì vậy không được đọc `tdp_w` của snapshot Intel như TDP/Processor Base Power
  thống nhất hoặc dùng nó để tính PSU. Giữ nguyên hash của ảnh chụp lịch sử;
  các trường thiếu điều kiện và lẫn nghĩa này chưa phải dữ liệu đã được sửa.
- Đối chiếu 19 bản ghi GPU iBlessi theo model/URL: 8 dòng ASUS đã đối chiếu với
  trang hãng ở phần kiểm tra trước; 11 dòng ASRock/Sapphire/XFX/PowerColor đã
  kiểm tra thêm về model, VRAM, bus PCIe và kích thước. Có hai sai khác số liệu:
  Sapphire PULSE RX 7800 XT ghi 266 W Typical Board Power trong khi snapshot
  ghi `tgp_w: 263`; ASRock RX 7700 XT Challenger dài 267 mm còn snapshot ghi
  266 mm. ASRock RX 7600 dài 269,2 mm (snapshot làm tròn 269 mm); RX 9070
  Challenger, Arc B570/B580 và Sapphire RX 9060 XT/9070 GRE/9070 XT khớp các
  trường VRAM, giao tiếp và kích thước đã kiểm tra. Nguồn hãng: [Sapphire RX
  7800 XT](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7800-xt-16g-gddr6),
  [ASRock RX 7700 XT](https://www.asrock.com/Graphics-Card/AMD/Radeon%20RX%207700%20XT%20Challenger%2012GB%20OC/index.asp),
  [Sapphire RX 9060 XT](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9060-xt-8g-gddr6),
  [Sapphire RX 9070 GRE](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9070-gre-12g-gddr6),
  [Sapphire RX 9070 XT](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9070-xt-16g-gddr6),
  [ASRock Arc B570](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20B570%20Challenger%2010GB%20OC/) và
  [ASRock Arc B580](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20B580%20Challenger%2012GB%20OC/).
  PowerColor RX 7900 GRE phân biệt chiều dài 290 mm của card với 303 mm khi có
  bracket; snapshot ghi 303 mm mà không chú thích điều kiện. XFX RX 7900 XTX xác
  nhận card dài 344 mm/24 GB nhưng trang hãng không công bố TGP tương ứng; không
  đủ căn cứ xác nhận `tgp_w: 327`. Nguồn: [PowerColor RX 7900 GRE](https://www.powercolor.com/product-detail186.htm),
  [XFX RX 7900 XTX](https://www.xfxforce.com/shop/xfx-speedster-merc-310-7900xtx-black-edition).
  Giữ hash nguồn lịch sử nguyên vẹn; các sai khác/thiếu điều kiện này chưa được
  sửa trong snapshot SQL.
  Prompt backend hiện đính kèm giới hạn đã biết cho các bản ghi CPU/GPU iBlessi
  để model không trình bày chúng như thông số đã xác minh; việc này không đổi
  dữ liệu gốc hay hash trong SQL.

- Đối chiếu 11 bản ghi case iBlessi với trang hãng. Mười dòng khớp các số đo
  chính đã kiểm tra; có một sai số và một số điều kiện/thiếu sót cần giữ rõ:
  - Cooler Master MasterBox Q300L đúng SKU `MCB-Q300L-KANN-S00`: snapshot ghi
    tản CPU tối đa 157 mm, trang Cooler Master ghi 159 mm; GPU 360 mm khớp.
  - MasterBox NR200 khớp tản CPU 155 mm và GPU 330 mm khi lắp GPU ngang, nhưng
    hãng còn hỗ trợ Mini-DTX (snapshot chỉ có ITX); khi dựng GPU dọc, tản CPU tối
    đa giảm còn 76 mm.
  - Fractal Ridge ghi GPU 325 mm khi lắp SSD trước phía trên; tháo SSD thì tối đa
    335 mm. Với hai quạt bên đi kèm, độ dày GPU tối đa là 57 mm.
  - Fractal Terra dùng spine điều chỉnh: tản CPU cao tối đa từ 48 đến 77 mm tùy
    vị trí; độ dày GPU khả dụng cũng thay đổi theo vị trí và bề ngang GPU. Hai số
    tối đa không thể được đánh giá tách rời khi lắp linh kiện.
  - MONTECH XR khớp 175 mm/420 mm nhưng trang hãng hỗ trợ ATX, Micro-ATX và
    Mini-ITX, trong khi mảng form factor snapshot chỉ ghi ATX. NZXT H5 Flow 2024
    và Thermaltake View 270 Plus TG ARGB đều có hỗ trợ thêm E-ATX theo giới hạn
    kích thước hãng, nhưng snapshot không liệt kê E-ATX.
  - Các dòng còn lại đã đối chiếu khớp số đo chính: be quiet! Pure Base 501
    (178/368 mm), Corsair FRAME 4000D RS ARGB (170/430 mm), Lian Li A3-mATX
    (165/415 mm), Lian Li Vector V100RX (178/420 mm), NZXT H5 Flow 2024
    (170/410 mm) và Thermaltake View 270 Plus TG ARGB (180/420 mm).
  Nguồn hãng: [Cooler Master Q300L](https://www.coolermaster.com/en-us/products/masterbox-q300l.html),
  [Cooler Master NR200](https://www.coolermaster.com/en-global/products/masterbox-nr200.html),
  [Fractal Ridge](https://assets.fractal-design.com/files/uxzbxy2o/production/0a886c56e7ba1f672acf612d4687aa3ee67328db.pdf),
  [Fractal Terra](https://support.fractal-design.com/support/solutions/articles/4000194849),
  [MONTECH XR](https://www.montechpc.com/xr),
  [NZXT H5 Flow 2024](https://support.nzxt.com/hc/en-us/articles/40225168535451-H5-Flow-2024-Specs),
  [be quiet! Pure Base 501](https://www.bequiet.com/en/case/5321),
  [Lian Li A3-mATX](https://lian-li.com/product/a3-matx/),
  [Lian Li Vector V100/V100R](https://lian-li.com/product/vector-v100/),
  [Thermaltake View 270 Plus TG ARGB](https://thermaltake.com/products/view-270-tg-argb-plus-mid-tower-chassis) và
  [Corsair FRAME 4000D](https://www.corsair.com/jp/cf/explorer/diy-builder/cases/corsair-frame-4000-series/).
  Dữ liệu SQL giữ nguyên snapshot/hash gốc. Prompt backend nay gắn các điều kiện
  trên với bản ghi case tương ứng để tránh kết luận tương thích sai.
- Đối chiếu thêm 9 bản ghi PSU với trang hãng: công suất, chứng nhận hiệu suất,
  chuẩn ATX và đầu cáp PCIe 5.x nhìn chung khớp model. Có hai giới hạn về cách
  hiểu trường:
  - `form_factor` ở 8 dòng ghi `ATX 3.0`/`ATX 3.1`, là chuẩn điện ATX chứ không
    phải kích cỡ vật lý. Chỉ PSU Lian Li SP750 V2 ghi `SFX` trong trường này.
    Không dùng trường đó để xác nhận PSU lắp vừa case; kiểm tra cỡ ATX/SFX và
    chiều dài thật theo đúng model.
  - Dòng MSI MPG A850GS ghi `pcie_5_connectors: 2`; trang MSI gọi “Dual-native”
    nhưng danh sách đầu phía GPU ghi 1 đầu 12V-2x6. Số đếm có thể tính đầu phía
    PSU hoặc cáp khác nhau; không diễn giải thành hai đầu GPU nếu chưa đối chiếu
    sơ đồ cáp của đúng SKU.
  Nguồn hãng: [ASRock PG-1600G](https://pg.asrock.com/Power-Supply/PG-1600G/index.asp),
  [ASUS ROG Strix 1000W Platinum](https://rog.asus.com/us/power-supply-units/rog-strix/rog-strix-1000p-gaming/spec/),
  [be quiet! Dark Power 13](https://www.bequiet.com/en/powersupply/4044),
  [be quiet! Power Zone 2](https://www.bequiet.com/en/powersupply/5762),
  [Cooler Master MWE Gold 850 V3](https://www.coolermaster.com/en-global/products/mwe-gold-850-v3-atx-3-1.html),
  [Lian Li SP750 V2](https://lian-li.com/product/sp-v2/),
  [MSI MPG A850GS PCIE5](https://us.msi.com/Power-Supply/MPG-A850GS-PCIE5),
  [NZXT C1000 Gold ATX 3.1](https://nzxt.com/products/c1000-gold-atx) và
  [Thermaltake Toughpower GT 850W](https://uk.thermaltake.com/products/toughpower-gt-850w-atx31).
  Prompt backend hiện giữ các điều kiện này khi PSU snapshot được đưa vào câu trả lời.
- Đối chiếu 12 bản ghi SSD với datasheet hãng theo dung lượng: Samsung 870 EVO
  2 TB, 9100 PRO 1/2/4 TB, 990 EVO Plus 4 TB, 990 PRO 1/4 TB; WD Blue SA510
  2 TB, WD_BLACK SN7100 1 TB, SN8100 2/4 TB và SN850X 8 TB. Dung lượng, giao
  tiếp M.2/SATA và tốc độ đọc/ghi tuần tự được đối chiếu khớp các trang hãng.
  Samsung 990 EVO Plus hỗ trợ PCIe Gen4 x4 **hoặc** Gen5 x2; trường `interface`
  trong snapshot chỉ ghi Gen4 x4 nên chưa liệt kê hết khả năng tương thích.
  Tốc độ là mức “up to” của hãng, không phải cam kết tốc độ trên mọi máy.
  Datasheet hãng: [Samsung 870 EVO](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_SSD_870_EVO_Data_Sheet_Rev1.1_230509_10129500053000.pdf),
  [Samsung 9100 PRO](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_9100_PRO_Datasheet_Rev.2.0_10149814992944.pdf),
  [Samsung 990 EVO Plus](https://download.semiconductor.samsung.com/resources/data-sheet/samsung_nvme_ssd_990_evo_plus_datasheet_rev.1.0.pdf),
  [Samsung 990 PRO](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_Datasheet_Rev.1.0_10129514072296.pdf),
  [WD Blue SA510](https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-blue-ssd/product-brief-wd-blue-sa510-sata-ssd.pdf),
  [WD_BLACK SN7100](https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-black-ssd/data-sheet-wd-black-sn7100-nvme-ssd.pdf),
  [WD_BLACK SN8100](https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-black-ssd/data-sheet-wd-black-sn8100-nvme-ssd.pdf) và
  [WD_BLACK SN850X](https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-black-ssd/data-sheet-wd-black-sn850x-nvme-ssd.pdf).

Để snapshot lịch sử không ảnh hưởng các câu trả lời về linh kiện hiện hành,
backend chỉ truy vấn `ai_external_parts_reference` khi câu hỏi nêu rõ bộ/tập dữ
liệu tham khảo hoặc tên corpus. Hỏi model CPU/GPU thông thường không đưa các
dòng chưa xác minh hiện hành vào prompt; catalog và giá vận hành tiếp tục lấy từ
`dbo.products`/`dbo.market`. Corpus cũ vẫn giữ nguyên và chỉ được trả lời như
tham khảo khi người dùng yêu cầu rõ.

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
| `gpu-4060-msi` | Ventus 2X Black OC, dài 199 mm, PSU 550 W; datasheet ghi mức tiêu thụ 115 W hoặc 120 W nên SQL lưu 120 W làm cận trên cho ước tính tải | [MSI RTX 4060 Ventus](https://storage-asset.msi.com/datasheet/vga/global/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC.pdf) |
| `mb-b650m` | B650M Gaming Plus WiFi, AM5, DDR5, mATX | [MSI B650M Gaming Plus WiFi](https://www.msi.com/Motherboard/B650M-GAMING-PLUS-WIFI/Specification) |
| `mb-b650-aorus` | B650 AORUS Elite AX, AM5, DDR5, ATX | [Gigabyte B650 AORUS Elite AX](https://www.gigabyte.com/Motherboard/B650-AORUS-ELITE-AX-rev-12/sp) |
| `case-air-100` | AIR 100, mATX, GPU tối đa khoảng 330 mm | [MONTECH AIR 100 ARGB](https://www.montechpc.com/air-100-argb) |
| `case-h5-flow` | H5 Flow đời 2022, ATX/mATX, GPU tối đa 365 mm khi không lắp quạt/radiator phía trước | [NZXT H5 (2022)](https://support.nzxt.com/hc/en-us/articles/37734705208347-H5-2022-Series-Specs) |
| `cooler-ak400` | DeepCool AK400 hỗ trợ AM5 | [DeepCool AK400](https://www.deepcool.com/products/Cooling/cpuaircoolers/AK400-Performance-CPU-Cooler-1700-AM5/2021/15222.shtml) |
| `psu-650` | Corsair RM650e, công suất tổng 650 W | [Corsair RM650e](https://www.corsair.com/ca/en/explorer/diy-builder/power-supply-units/corsair-rme-series-2025/) |
| `psu-750` | Cooler Master MWE Gold 750 V2, công suất 750 W | [Cooler Master MWE Gold 750 V2](https://www.coolermaster.com/en-global/products/mwe-gold-750-v2-full-modular.html) |
| `ram-16-ddr5` | Corsair Vengeance 1×16 GB DDR5-5200 CL40, SKU `CMK16GX5M1B5200C40`, Intel XMP 3.0 | [Corsair SKU CMK16GX5M1B5200C40](https://www.corsair.com/ww/en/p/memory/cmk16gx5m1b5200c40/vengeance-16gb-1x16gb-ddr5-dram-5200mhz-c40-memory-kit-black-cmk16gx5m1b5200c40) |
| `ram-32-ddr5` | Kingston FURY Beast 2×16 GB DDR5-5600 CL40, SKU `KF556C40BBK2-32`, XMP 3.0 | [Kingston SKU KF556C40BBK2-32](https://www.kingston.com/en/memory/search?partid=KF556C40BBK2-32) |
| `ssd-nv2` | Kingston NV2 1 TB, M.2 2280, PCIe 4.0 x4 | [Kingston NV2](https://www.kingston.com/datasheets/snv2s_en.pdf) |
| `ssd-sn770` | WD_BLACK SN770 1 TB, PCIe Gen4 | [WD_BLACK SN770](https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-black-ssd/product-brief-wd-black-sn770-nvme-ssd.pdf) |

Hai tốc độ DDR5-5200/5600 ở trên là profile ép xung, không phải tốc độ SPD mặc
định: tài liệu Corsair và Kingston ghi SPD JEDEC 4800. Main Gigabyte B650 AORUS
Elite AX công bố hỗ trợ cả XMP và EXPO; MSI B650M Gaming Plus WiFi công bố EXPO.
Vì vậy tên catalog nay ghi rõ XMP; việc đạt tốc độ profile còn tùy CPU, main,
BIOS và danh sách QVL. Bộ kiểm tra tương thích hiện xác nhận loại DDR5, không
cam kết mức ép xung cụ thể.

### Đối chiếu giá bán lẻ tại Việt Nam ngày 15/12/2026

SQL hiện có 0 báo giá thị trường; 17 giá catalog được API trả về với nhãn
`catalog_estimate`. Các giá dưới đây là ảnh chụp của cửa hàng cụ thể, không phải
giá trung bình thị trường. Giá estimate được đồng bộ với báo giá khi xác định
được đúng biến thể và trang đang niêm yết giá; các trường hợp thiếu SKU, yêu cầu
liên hệ hoặc chưa xác nhận tồn kho vẫn được giữ trạng thái tương ứng.

| ID | Giá estimate trong SQL | Trang bán lẻ đối chiếu | Kết quả |
|---|---:|---|---|
| `cpu-7600` | 4.830.000đ | [Lê Phụng: Ryzen 5 7600, 4.830.000đ](https://lephung.vn/san-pham/amd-ryzen-5-7600) | Trang cập nhật 15/12/2026, kèm Wraith Stealth, yêu cầu liên hệ kiểm tra hàng. Estimate đã căn theo báo giá; chưa chốt biến thể đóng hộp/OEM nên giữ `contact` và `variant_uncertain`. |
| `cpu-7800x3d` | 11.990.000đ | [GEARVN: Ryzen 7 7800X3D, 11.990.000đ](https://gearvn.com/products/amd-ryzen-7-7800x3d) | Mã CPU-AMD-RYZ-7-7800X3D khớp model; estimate đã căn theo giá trang. Trang không xác nhận tồn kho và chưa làm rõ biến thể nên giữ `unknown` và `variant_uncertain`. |
| `gpu-4060` | 8.690.000đ | [Cường Tech: 8.690.000đ](https://cuongtech.vn/san-pham/vga-asus-dual-rtx-4060-oc-8gb) | Trang ghi còn hàng; chưa nêu SKU/phiên bản bo mạch nên SQL hạ độ khớp xuống `variant_uncertain`. |
| `gpu-4060-msi` | 8.450.000đ | [PCStore: MSI RTX 4060 Ventus 2X Black OC, 8.450.000đ](https://pcstore.vn/linh-kien/card-man-hinh-msi-rtx-4060-ventus-2x-black-8gb-oc-7631.html) | Đúng model; estimate đã căn theo giá niêm yết. Trang có luồng mua/giao hàng nhưng không xác nhận tồn kho, nên giữ `unknown`. |
| `gpu-4060-gigabyte` | 7.999.000đ | [Quốc Việt: Gigabyte RTX 4060 Windforce OC, mã N4060WF2OC_8GD, 7.999.000đ](https://qvc.vn/vga-gigabyte-rtx-4060-windforce-oc-8gb-n4060wf2oc-8gd.html) | Đúng SKU; trang hiện vẫn niêm yết 7.999.000đ nhưng báo tạm hết hàng. Estimate giữ nhãn ước tính; trạng thái SQL là `out_of_stock`, không khẳng định mua được. |
| `gpu-3060-zotac` | 7.850.000đ | [365PC: Twin Edge 12GB 7.850.000đ](https://365pc.vn/card-man-hinh-zotac-rtx-3060-12g-gddr6-gaming-twin-edge-new-601-15.html) | Đúng model, 224,1 mm, PSU 600W; trang ghi còn hàng và bảo hành 36 tháng. Estimate SQL đã cập nhật theo báo giá này. |
| `mb-b650-aorus` | 6.899.000đ | [NPCShop: 6.899.000đ](https://npcshop.vn/mainboard-gigabyte-b650-aorus-elite-ax-ddr5) | Đúng B650 AORUS Elite AX, trang ghi còn hàng; estimate SQL đã cập nhật. |
| `mb-b650m` | 3.590.000đ | [Lê Phụng: 3.590.000đ](https://lephung.vn/san-pham/mainboard-msi-b650m-gaming-plus-wifi) | Đúng model, trang cập nhật 14/12/2026 và ghi có sẵn; estimate SQL đã cập nhật. |
| `case-air-100` | 1.250.000đ | [KCCSHOP: Air 100 ARGB Black 1.250.000đ](https://kccshop.vn/vo-case-montech-air-100-argb-black-c631cnc10003/) | Trang xác nhận SKU C631CNC10003, mATX, GPU tối đa 330 mm và còn hàng; SQL đã ghi rõ biến thể này. |
| `case-h5-flow` | 1.730.000đ | [Lê Phụng: H5 Flow 1.730.000đ](https://lephung.vn/san-pham/nzxt-h5-flow-all-black) | Trang sản phẩm ghi ATX/mATX/ITX, khoảng GPU 365 mm và tản 165 mm, khớp H5 Flow (2022); H5 Flow 2024 được niêm yết riêng. Cần liên hệ xác nhận hàng. |
| `cooler-ak400` | 590.000đ | [KCCSHOP: AK400 590.000đ](https://kccshop.vn/tan-nhiet-cpu-chinh-hang-deepcool-ak400/) | Trang hiện báo còn hàng; estimate đã căn theo giá niêm yết. Giữ `variant_uncertain` vì trang không nêu SKU. |
| `psu-750` | 2.590.000đ | [Bảo An PC: MWE Gold 750 V2 2.590.000đ](https://baoanpc.com/psu-nguon-may-tinh/nguon-may-tinh-cooler-master-mwe-gold-750-v2-750w-80-plus-gold-mau-den-full-modular-pv405.html) | Đúng V2 full modular; trang ghi còn hàng và bảo hành 60 tháng; tên/estimate SQL đã làm rõ theo biến thể. |
| `psu-650` | 1.790.000đ | [CellphoneS: Corsair RM650e](https://cellphones.com.vn/nguon-may-tinh-corsair-rm650e.html) | Trang báo hết hàng, không có giá; giữ estimate cũ và không coi đó là giá hiện hành. |
| `ram-16-ddr5` | 5.790.000đ | [Lê Phụng: Corsair CMK16GX5M1B5200C40](https://lephung.vn/san-pham/ram-5-corsair-16gb-5200-cmk-c40) | Đúng 1×16GB DDR5-5200 CL40; trang cập nhật 15/12/2026 nhưng yêu cầu liên hệ kiểm tra hàng. SQL đã ghi SKU và estimate theo giá niêm yết. |
| `ram-32-ddr5` | 13.959.000đ | [Trí Việt: Kingston KF556C40BBK2-32](https://trivietpc.vn/ram-desktop-kingston-fury-beast-32gb-ddr5-kf556c40bbk2-32/) | Đối chiếu lại trực tiếp ngày 15/12/2026: đúng kit 2×16GB DDR5-5600 CL40, giá 13.959.000đ và có sẵn tại Hà Nội. Giảm estimate và báo giá SQL 550.000đ so với lần kiểm tra trước. |
| `ssd-nv2` | 1.600.000đ | [TechSpace: NV2 1TB 1.600.000đ](https://techspace.vn/o-cung-ssd-kingston-nv2-1tb-pcie-4-0-x4) | Đúng NV2 1TB, trang ghi còn hàng; estimate SQL đã cập nhật. |
| `ssd-sn770` | 2.190.000đ | [GEARVN: SN770 1TB 2.190.000đ](https://gearvn.com/products/ssd-wd-black-sn770-1tb-m-2-nvme-pcie-gen4) | Trang hiện ghi đúng model 1 TB và giá 2.190.000đ; estimate đã căn theo báo giá. Tồn kho vẫn `unknown` vì trang không xác nhận rõ. |

Các báo giá cửa hàng lưu riêng trong năm cột provenance của `dbo.linh_kien`;
17 sản phẩm có URL/ngày kiểm tra và 16 có giá niêm yết. Cả 16 estimate hiện bằng
báo giá cửa hàng đã ghi; giá trị và trạng thái tồn kho/độ khớp SKU vẫn là hai
thông tin riêng, nên các dòng cần liên hệ hoặc chưa xác nhận tồn kho không được
coi là hàng có sẵn. `psu-650` không có báo giá vì trang bán lẻ báo hết hàng, còn
estimate cũ được giữ riêng. Các estimate vẫn được API gắn nhãn `catalog_estimate`; không có báo giá nào được ghi vào
`gia_thi_truong`. Một giá từ một cửa hàng không đại diện cho giá trung bình hoặc
giá áp dụng ở mọi thành phố.

Schema compact đang có 13 bảng vật lý và 30 view. Backup trước cập nhật nằm tại
`PCBuildLocal_before_external_audit_20261214T171733Z.bak` (lưu ngoài repository trên máy SQL);
backup trạng thái sau cập nhật nằm tại
`PCBuildLocal_catalog_audit_20261214T173237Z.bak` (lưu ngoài repository trên máy SQL).
Cả hai đều qua `BACKUP ... WITH CHECKSUM` và `RESTORE VERIFYONLY ... WITH
CHECKSUM`. `DBCC CHECKDB` sau cập nhật không báo lỗi;
`DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS` không trả về vi phạm. SQL xác nhận
17 sản phẩm, 0 giá thị trường, 45.525 dòng reference, 2.000 dòng training và
8 ví dụ runtime; 46 linh kiện trong build đã lưu đều khớp ID catalog. Giá sản phẩm null/không dương, ID thiếu/trùng đều bằng 0.
Đã chạy migration provenance có kiểm tra target và backup bằng quyền quản trị
qua SSH; migration xác nhận 17 sản phẩm, 17 URL và 16 báo giá. Không cấp thêm
quyền cho tài khoản runtime. Backup cuối sau migration
`PCBuildLocal_audit_complete_20261214T182802.932Z.bak` qua
`RESTORE VERIFYONLY WITH CHECKSUM`; `DBCC CHECKDB` và kiểm tra constraint chạy
lại sau backup đều không báo lỗi.

Đối chiếu lại trực tiếp trang Trí Việt ngày 15/12 cho đúng SKU
`KF556C40BBK2-32` cho thấy giá mới 13.959.000đ, có sẵn tại Hà Nội. Đã sửa cả
giá estimate `dbo.linh_kien.gia` và báo giá nguồn từ 14.509.000đ; API runtime
đọc lại cả hai trường ở mức 13.959.000đ. Migration kiểm tra không còn estimate
lệch báo giá trong 16 sản phẩm có giá nguồn. `DBCC CHECKDB` và
`DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS` sau cập nhật không báo lỗi; schema
vẫn 13 bảng/30 view, 17 sản phẩm, 17 URL, 16 báo giá, 0 dòng market và 0 khóa
ngoại/CHECK lỗi hoặc chưa tin cậy. Backup mới nhất sau cập nhật là
`/var/opt/mssql/data/PCBuildLocal_final_retail_refresh_20261214T184220Z.bak`,
`COPY_ONLY` có checksum và qua `RESTORE VERIFYONLY WITH CHECKSUM`.

Ngày 15/12, file dữ liệu/nhật ký lúc bắt đầu là 200/264 MB; dung lượng đã dùng
lần lượt khoảng 60/16 MB. Sau hai lần thu gọn có backup và checkpoint, file dữ
liệu còn 96 MB, log còn 40 MB (SQL Server giữ một VLF cuối); tổng giảm từ 464
xuống 136 MB, tức 328 MB (khoảng 71%). `sp_spaceused` ghi 61.168 KB đã cấp phát,
40.104 KB data và 17.208 KB index; file còn 36 MB trống. Log hiện chiếm khoảng
6 MB trong file 40 MB. Mức tăng tự động đặt 32 MB cho data và 16 MB cho log; recovery
model vẫn `SIMPLE`. Backup trước lần thu gọn cuối
`PCBuildLocal_before_final_shrink_20261214T174857Z.bak` và backup cuối
`PCBuildLocal_final_compacted_20261214T174914Z.bak` đều qua
`RESTORE VERIFYONLY WITH CHECKSUM`. `DBCC CHECKDB` và kiểm tra constraint sau
thu gọn không báo lỗi.

Phát hiện lỗi lệch ngày khi bind `Date` từ Node.js vào SQL `DATE`: năm hàng bị
ghi 14/12 dù mã kiểm tra khai báo 15/12. Đã đổi sang chuỗi ISO với
`CONVERT(date, ..., 23)`, sửa năm hàng và xác nhận cả 17 URL bán lẻ có ngày kiểm
tra `2026-12-15`. Estimate AK400 và SN770 được căn theo giá đang hiển thị; tồn
kho SN770 vẫn để `unknown` vì trang không xác nhận rõ. Cùng ngày đã căn thêm
estimate Ryzen 5 7600, Ryzen 7 7800X3D, Gigabyte RTX 4060 Windforce OC và MSI
RTX 4060 Ventus 2X Black theo báo giá cửa hàng. Giá các CPU/RTX 4060 MSI đã khớp
giá ghi trong SQL; Gigabyte được đổi nguồn cũ sang đúng SKU N4060WF2OC_8GD.

Đối chiếu trước đó dùng trang An Phát cho Gigabyte RTX 4060 Windforce OC. Khi
kiểm tra lại ngày 15/12, trang này không truy cập được; trang Quốc Việt hiện
niêm yết đúng SKU `N4060WF2OC_8GD` ở mức 7.999.000đ nhưng báo tạm hết hàng. Bản
ghi SQL đã chuyển nguồn sang trang có thể kiểm tra được và đổi tình trạng từ
`available` sang `out_of_stock`; giá catalog vẫn mang nhãn estimate.

Datasheet hiện tại của MSI ghi mức tiêu thụ điện card RTX 4060 Ventus 2X Black
là 115 W hoặc 120 W. Vì schema chỉ có một trường công suất, SQL lưu 120 W làm
cận trên bảo thủ cho phép tính tải. Prompt AI nêu rõ cả hai giá trị và không
gọi 120 W là mức tiêu thụ cố định.

Quyền runtime giữ ở mức tối thiểu: `pcbuild_app` thuộc `pcbuild_runtime`, không
phải `db_owner`, `db_datawriter` hay `sysadmin`; vai trò runtime chỉ có quyền
trên các bảng/view cần cho thao tác ứng dụng và một số cột sản phẩm. Vì vậy API
đọc catalog và các thao tác nghiệp vụ hoạt động, còn sửa catalog là công việc
quản trị riêng. SSH bằng khóa vào máy Linux thành công; không đưa địa chỉ máy,
khóa hoặc thông tin xác thực vào kho mã.

### Giới hạn còn lại

- Ryzen 5 7600 chưa phân biệt bản đóng hộp/OEM. Trang ASUS RTX 4060 không công
  bố mã SKU cụ thể nên giữ độ khớp `variant_uncertain`. Trang Gigabyte ghi còn
  hàng; PCStore không xác nhận tồn kho MSI và GEARVN không xác nhận tồn kho SN770,
  nên hai dòng đó vẫn để `unknown`.
- RM650e đang hết hàng ở nguồn được kiểm tra và trang không công bố giá. Nguồn
  AK400 không nêu SKU cụ thể; giá các CPU đã khớp trang bán nhưng vẫn cần xác
  nhận biến thể và hàng thực tế trước khi chốt mua.
- Giá catalog còn gắn `catalog_estimate`; một giá cửa hàng không phải giá trung
  bình hay cam kết giá tại mọi thành phố. Không có giá vùng trong `gia_thi_truong`.
- 45.525 bản ghi tham khảo khớp hash và provenance, nhưng không thể mở lại từng
  URL của toàn bộ corpus để xác minh từng thông số hiện hành. Tập này được giữ
  làm tham khảo lịch sử, không làm nguồn dữ liệu thực tế có thẩm quyền.

## Kiểm thử sau cập nhật

- Sau cập nhật catalog ngày 15/12: backend `npm test` 60/60 qua;
  `npm run test:sql-integration` và `npm run test:marketplace-integration` qua.
  Tài khoản runtime đọc lại 17 sản phẩm; truy vấn đối chiếu xác nhận 17/17 URL
  có ngày đúng, 16/16 estimate có báo giá khớp giá niêm yết và metadata lưu đúng.
- Sau khi đối chiếu lại giá kit Kingston, backend `npm test` tiếp tục qua 60/60;
  `migrate:retail-references --dry-run` xác nhận target, 13 bảng, 30 view và 17
  sản phẩm. `test:sql-integration` đọc lại 45.525 reference, 2.000 mẫu SFT và 17
  sản phẩm trên `PCBuildLocal`; API runtime trả 17 sản phẩm, 16 báo giá và 0
  estimate lệch giá nguồn. Model bị stub trong lượt SQL integration này.
- Các file backend thay đổi đã qua `node --check`. Migration đổi ngày ISO sang
  SQL `DATE` bằng style 23; bài kiểm thử khóa hành vi này cùng trạng thái AK400
  và nguồn/mức khớp SKU Gigabyte.
- `npm run test:sql-integration`: qua với SQL Server thật; truy vấn 45.525 tham
  khảo, 2.000 SFT và 17 sản phẩm. Lời gọi suy luận được mock trong kiểm thử này.
- `npm run test:marketplace-integration`: qua với SQL runtime giới hạn quyền;
  lượt chạy có `PCBUILD_TEST_LM_STUDIO=true` kiểm tra chat thật qua backend tới
  LM Studio; dữ liệu kiểm thử được dọn.
- Kiểm tra bổ sung ngày 15/12/2026 sau khi giới hạn tra cứu corpus lịch sử:
  backend `npm test` đạt 62/62; bài `api.test.js` xác nhận câu hỏi sản phẩm có
  mã số không truy vấn corpus tĩnh, còn `test:sql-integration` vẫn truy xuất
  được đúng nguồn/commit/ngày khi người dùng hỏi rõ bộ tham khảo. Bài SQL đọc
  và đối chiếu 45.525 reference, 2.000 mẫu SFT và metadata của đủ 17 sản phẩm.
- Xác minh quyền runtime ngày 15/12: dry-run báo `pcbuild_app` thuộc
  `pcbuild_runtime`, không thuộc `db_owner`, schema có 13 bảng/30 view. Gọi
  `ensureFeatureSchema()` bằng chính tài khoản runtime thành công; API trả
  `/health` HTTP 200 và `/api/v1/products` HTTP 200 với 17 sản phẩm. Lệnh thử
  cập nhật `dbo.products.price` bị SQL từ chối (lỗi 230); đây là quyền quản trị
  catalog được giữ riêng, không cản khởi động hay thao tác nghiệp vụ của app.
  Truy vấn sau đó xác nhận 0 transaction còn mở, giá Ryzen 5 7600 vẫn 4.830.000đ,
  database vẫn có 17 sản phẩm và 0 giá thị trường.
- Sau khi thu gọn file SQL, chạy lại `npm test` (60/60),
  `npm run test:sql-integration` và `npm run test:marketplace-integration`; cả ba
  đều qua. Tài khoản runtime vẫn đọc được catalog, 45.525 dòng reference và
  2.000 dòng training; SQL integration không gọi model thật.
- Kiểm tra lại toàn bộ cột JSON trong tài khoản, build, quét, AI, nội dung,
  đề nghị và kiểm duyệt: 0 JSON sai; 0 giá không hợp lệ; 0 provenance tham khảo
  thiếu trường; 0 hash reference/training trùng; 0 khóa ngoại hoặc CHECK không
  bật/tin cậy.
- SQL sau kiểm tra: 13 bảng, 30 view, 17 sản phẩm; không có hàng giá thị trường,
  khóa ngoại lỗi, lỗi CHECK, JSON sai định dạng hoặc dữ liệu tích hợp còn sót.
- Lần kiểm tra hiện tại: backend API trả HTTP 200 qua localhost và HTTPS ngrok;
  tài khoản runtime đọc 17 sản phẩm cùng metadata báo giá. LM Studio `/v1/models`
  trả HTTP 200 và liệt kê 2 model; kiểm thử marketplace gọi chat qua backend
  thành công.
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
- Lượt đối chiếu SQL chỉ đọc bổ sung ngày 15/12/2026: manifest SHA-256 của hai
  tệp dữ liệu khớp; 45.525/45.525 bản tham khảo và 2.000/2.000 mẫu SFT khớp
  từng hash, trường nguồn, thông số/nội dung, thứ tự và provenance; không có
  dòng thiếu, thừa, trùng hoặc lệch. `npm run test:sql-integration` đã được
  mở rộng để tự kiểm tra lại toàn bộ các trường này với SQL Server thật.
- Đối chiếu lại catalog ngày 15/12/2026: metadata bán lẻ của 17/17 sản phẩm
  khớp snapshot gồm giá, URL, ngày kiểm tra, tồn kho và độ khớp SKU; 16/16 giá
  estimate có báo giá bằng nhau, 1 PSU hết hàng không có báo giá, 0 giá thị
  trường. Bài
  `test:sql-integration` kiểm tra các trường này cùng corpus trên SQL thật.
- Kiểm tra trực tiếp lại trang Gigabyte ngày 15/12: trang An Phát không truy cập
  được; Quốc Việt niêm yết đúng mã `N4060WF2OC_8GD` giá 7.999.000đ và ghi tạm
  hết hàng. SQL đã đổi provenance sang Quốc Việt và tình trạng sang
  `out_of_stock`; không coi đây là hàng mua được.
- Bản sao trước cập nhật `PCBuildLocal_before_gpu_quote_refresh_20261214T192547Z.bak`
  và bản sao sau cập nhật
  `PCBuildLocal_gpu_quote_refreshed_20261214T192745Z.bak` đều là `COPY_ONLY`,
  có checksum và qua `RESTORE VERIFYONLY WITH CHECKSUM`. Sau cập nhật, giá catalog
  và báo giá của Gigabyte đều là 7.999.000đ; 0 estimate lệch báo giá; `DBCC
  CHECKDB` và `DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS` không báo lỗi. Schema
  vẫn 13 bảng/30 view; file dữ liệu/log lần lượt 96/40 MB.
- Chạy `npm run test:marketplace-integration` qua HTTPS ngrok với
  `PCBUILD_TEST_LM_STUDIO=true`: chat thật qua backend tới LM Studio và các luồng
  marketplace/SQL đều qua; tiến trình tự dọn ảnh cùng dữ liệu tài khoản thử
  nghiệm `.invalid` trước khi thoát mã 0.
- Sau khi cập nhật SQL, `npm test` đạt 61/61 và `npm run test:sql-integration`
  đọc/đối chiếu đủ 45.525 reference, 2.000 SFT và metadata bán lẻ của 17 sản
  phẩm. Bài tích hợp đọc snapshot bán lẻ dùng bởi migration để kiểm tra lại giá,
  URL, ngày, tồn kho, SKU và giá estimate với SQL Server.

### Cập nhật audit trực tiếp ngày 15/12/2026

- Tạo backup trước cập nhật `PCBuildLocal_pre_live_fact_refresh_20261215.bak`
  và backup sau cập nhật `PCBuildLocal_after_live_fact_refresh_20261215.bak`.
  Cả hai ở ngoài repository, dùng `COPY_ONLY`, `CHECKSUM` và qua
  `RESTORE VERIFYONLY WITH CHECKSUM`.
- SQL cập nhật có điều kiện và trong transaction: Gigabyte RTX 4060 giữ estimate
  7.999.000đ nhưng provenance nay trỏ tới trang Quốc Việt, tình trạng
  `out_of_stock`; MSI RTX 4060 đổi công suất 115 W thành cận trên 120 W theo
  datasheet hãng. Không cấp thêm quyền ghi cho tài khoản runtime.
- Sau cập nhật, API bằng tài khoản runtime đọc lại 17 sản phẩm và trả đúng hai
  thay đổi trên. `DBCC CHECKDB` và `DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS`
  không báo lỗi; giá estimate có báo giá vẫn khớp, database còn 13 bảng/30 view,
  file dữ liệu/log 96/40 MB.
- `npm test`: 69/69; `npm run test:sql-integration` so sánh từng trường của
  45.525 bản tham khảo, 2.000 mẫu SFT và provenance bán lẻ của 17 sản phẩm.
  `npm run test:marketplace-integration` qua đăng nhập, các luồng marketplace
  và chat thật qua backend tới LM Studio; dữ liệu `.invalid` được dọn trước khi
  tiến trình kết thúc mã 0. API `/health` trả HTTP 200; LM Studio trả hai model.

### Hậu kiểm thu gọn database ngày 15/12/2026

- Trước khi thu gọn đã tạo backup `PCBuildLocal_pre_followup_compaction_20261214T2248Z.bak`;
  backup dùng `COPY_ONLY`, `CHECKSUM` và đã qua `RESTORE VERIFYONLY WITH CHECKSUM`.
- Sau backup, `CHECKPOINT` và thu gọn file một lần: MDF từ 96 MB xuống 72 MB,
  log từ 40 MB xuống 24 MB; tổng dung lượng cấp phát giảm 40 MB. Tại lần hậu
  kiểm, dữ liệu dùng 60,6 MB và log dùng khoảng 3,05 MB. Giữ nguyên thiết lập
  tự tăng file để database còn chỗ phát triển.
- Backup hậu kiểm `PCBuildLocal_post_shrink_20261214T225606Z.bak` nằm trong
  volume dữ liệu của SQL Server, ngoài repository; file nén 13 MB, có checksum
  và qua `RESTORE VERIFYONLY WITH CHECKSUM`. Chưa diễn tập restore database.
- Chạy lại `DBCC CHECKDB` và `DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS`; không
  có lỗi được báo. Truy vấn hậu kiểm thấy 13 bảng, 30 view, 17 linh kiện,
  47.533 dòng `du_lieu_ai` và 0 dòng `gia_thi_truong`.
- Sau thao tác, `npm test` đạt 69/69; `npm run test:sql-integration` tiếp tục
  đối chiếu đủ 45.525 tham khảo, 2.000 mẫu SFT và metadata 17 sản phẩm;
  `npm run test:marketplace-integration` cũng qua với SQL runtime và LM Studio.
- Đối chiếu hash xác nhận các dòng corpus khớp đúng snapshot đã ghim. Điều đó
  không chứng minh mọi thông số của 45.428 dòng PCPartPicker lịch sử là đúng
  ngoài đời: nguồn này không có URL riêng theo model. Các kết luận về dữ liệu
  thị trường hiện tại trong báo cáo chỉ áp dụng cho 17 sản phẩm catalog và
  nguồn hãng/cửa hàng đã nêu; không thể khẳng định đã xác minh thực tế từng
  dòng lịch sử của corpus.

### Hậu kiểm giới hạn bảng AI và kết nối ngày 15/12/2026

- Tạo full backup SQL `PCBuildLocal_post_cap_source_refresh_20261215T040318Z.bak`
  trên máy chủ sau khi bảng AI đã được giới hạn, dùng `COPY_ONLY`, `CHECKSUM`;
  `RESTORE VERIFYONLY ... WITH CHECKSUM` xác nhận hợp lệ. Backup nằm ngoài
  repository. Tài khoản runtime không được cấp quyền quản trị hoặc quyền sửa
  catalog.
- Trước khi giới hạn, `dbo.du_lieu_ai` có 47.533 dòng: 45.525 reference,
  2.000 SFT và 8 ví dụ. Sau transaction, bảng có 10.000 dòng: giữ 7.992
  reference, toàn bộ 2.000 SFT và 8 ví dụ; xóa 37.533 reference theo xếp hạng
  SHA-256 ổn định, cân bằng theo 9 nhóm linh kiện. Tệp nguồn vẫn nguyên vẹn.
- Kiểm tra SQL sau thao tác xác nhận cả 13 bảng vật lý đều không vượt 10.000:
  `anh_tin_dang` 4, `bao_cao_noi_dung` 2, `cau_hinh` 16, `de_nghi` 1,
  `du_lieu_ai` 10.000, `gia_thi_truong` 0, `hoi_thoai_tin_nhan` 66,
  `ket_qua_quet` 2, `linh_kien` 17, `nguoi_dung` 27, `noi_dung` 9,
  `su_kien_nguoi_dung` 18 và `tuong_tac` 4. `DBCC CHECKDB` và
  `DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS` không báo lỗi.
- `npm run test:sql-integration` đọc lại toàn bộ 7.992 reference còn lưu và so
  từng trường/hash với tập nguồn đã chọn; kiểm tra tương tự 2.000 mẫu SFT, 17
  báo giá bán lẻ và 17 sản phẩm catalog. Nguồn reference đã giữ có 97 dòng
  iBlessi và 7.895 dòng docyx. Đây là kiểm tra tính toàn vẹn của ảnh chụp, không
  phải xác nhận lại ngoài đời cho từng mẫu.
- Đối chiếu web trực tiếp ngày 15/12 xác nhận model và thông số kỹ thuật của đủ
  17 sản phẩm catalog với hãng; 16 sản phẩm có giá báo lẻ từ cửa hàng, một PSU
  hết hàng không có báo giá. Không có giá thị trường trong SQL, vì vậy một giá
  niêm yết cửa hàng vẫn chỉ là ảnh chụp, không đại diện giá trung bình hay mọi
  khu vực. URL của B650 AORUS Elite AX và H5 Flow đã được đổi sang trang sản
  phẩm cụ thể; giá và tình trạng không đổi.
- Sau kiểm tra live, 3 tài khoản `@pcbuild.invalid` còn lại là fixture demo cố
  định; tài khoản sinh ngẫu nhiên của lượt tích hợp không còn. Không gửi SMTP.
- `npm test` đạt 81/81; SQL integration và marketplace integration qua, gồm chat
  thật từ backend tới LM Studio. Flutter analyzer sạch, 23/23 bài test, build Web
  và APK release thành công; website typecheck/build thành công. ngrok HTTPS
  chỉ chuyển tiếp tới API cổng 3000; health qua tunnel trả 200 và Local Server
  LM Studio cổng 3105 không được công khai.
- Chạy lại `npm run cap:ai-table -- --target PCBuildLocal` ở chế độ xem trước sau
  khi đã thu gọn: xác nhận 13 bảng đúng inventory, không bảng nào vượt hạn mức,
  `du_lieu_ai` giữ đúng 10.000 dòng và không có dòng nào cần xóa thêm.
- `flutter build windows --release` bị chặn vì thiếu Visual Studio C++ toolchain.
  Lần kiểm tra ADB mới nhất không thấy điện thoại hoặc emulator; APK đã build
  nhưng lượt này chưa cài lên điện thoại thứ hai. Các target desktop/mobile còn
  lại cần runner phù hợp như mô tả trong README.

### Tái kiểm tra tiếp theo ngày 15/12/2026

- Truy vấn chỉ đọc trực tiếp xác nhận SQL Server `sql2025`, database
  `PCBuildLocal`, tài khoản runtime `pcbuild_app` thuộc `pcbuild_runtime`, không
  thuộc `sysadmin`/`db_owner`. Tất cả 13 bảng vẫn dưới 10.000 dòng; bảng AI có
  đúng 10.000. Lệnh xem trước `cap:ai-table` đề xuất xóa 0 dòng.
- Chạy lại `npm run test:sql-integration`: 7.992/7.992 bản tham khảo được so
  từng trường và hash với snapshot đã ghim; 2.000/2.000 mẫu SFT khớp; metadata
  báo giá của 17/17 sản phẩm khớp SQL. `DBCC CHECKDB` và
  `DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS` chạy bằng tài khoản quản trị
  trong container đều trả mã thoát 0, không phát hiện lỗi.
- Kiểm tra lại nguồn xác nhận 7.895 dòng docyx chỉ có provenance chung của
  repository, không có URL nhà sản xuất theo từng sản phẩm và không có ngày xác
  minh riêng. Hash xác nhận bản SQL khớp snapshot 2025, nhưng không xác nhận
  thông số ngoài đời. Vì vậy chưa thể kết luận toàn bộ corpus tham khảo 7.992
  dòng là chính xác hiện hành; mục tiêu đối chiếu thực tế cho mọi dòng vẫn còn
  dang dở.

### Cập nhật mới nhất: dọn object SSMS và đối chiếu lại dữ liệu ngày 15/12/2026

- Kết nối SSH tới máy Linux và SQL Server container `sql2025` thành công. Quyền
  SQL runtime được xác nhận qua đúng `.env` cục bộ: `pcbuild_app` thuộc
  `pcbuild_runtime`, không phải `db_owner`. Dry-run `configure:runtime-permissions`
  qua với 13 bảng và 30 view; không cấp thêm quyền.
- Tạo backup trước khi xóa object sơ đồ
  `PCBuildLocal_pre_diagram_cleanup_20261215T055153Z.bak` và backup trước khi
  cập nhật nhãn RAM `PCBuildLocal_pre_memory_profile_note_20261215T055535Z.bak`.
  Cả hai dùng `COPY_ONLY`, `CHECKSUM` và qua `RESTORE VERIFYONLY WITH CHECKSUM`.
- Bảng `dbo.sysdiagrams` có 0 dòng; cùng bảy thủ tục và một hàm SSMS không được
  ứng dụng sử dụng đã được gỡ trong transaction. Tổng cộng 9 object hỗ trợ
  diagram bị xóa. SQL hiện có 13 bảng nghiệp vụ, 30 view, không còn object tên
  diagram; khi bật Database Diagrams, SSMS có thể tạo lại nhóm này.
- `DBCC CHECKDB` không báo lỗi. `DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS`
  không trả vi phạm; 15/15 khóa ngoại và mọi check constraint đều bật/tin cậy.
  Kiểm tra lại 8 cột JSON có dữ liệu: 0 giá trị sai định dạng; 0 liên kết mồ côi
  ở bình luận, ảnh, đề nghị, tương tác, báo cáo, tin nhắn, khu vực người dùng/
  build/cảnh báo; 0 ứng viên scan trỏ tới linh kiện không tồn tại; 0 giá âm.
  Kiểm kê hiện tại:
  `anh_tin_dang` 4, `bao_cao_noi_dung` 2, `cau_hinh` 16, `de_nghi` 1,
  `du_lieu_ai` 8, `gia_thi_truong` 0, `hoi_thoai_tin_nhan` 66,
  `ket_qua_quet` 2, `linh_kien` 17, `nguoi_dung` 27, `noi_dung` 9,
  `su_kien_nguoi_dung` 18 và `tuong_tac` 4. Không bảng nào vượt 10.000 dòng.
- `gia_thi_truong` rỗng vì các giá cũ không có nguồn xác minh đã được xóa; vẫn
  giữ bảng vì API dùng nó cho giá theo khu vực, lịch sử và cảnh báo. Ba tài
  khoản `@pcbuild.invalid` và các build/nội dung demo được giữ làm fixture giải
  thích sản phẩm; đây không phải dữ liệu người dùng thật.
- `du_lieu_ai` hiện chỉ giữ 8 ví dụ hướng dẫn đã duyệt; có 0 dòng tham khảo và
  0 mẫu SFT trong database. Hai corpus offline còn ở tệp cục bộ với 45.525 bản
  tham khảo và 2.000 mẫu SFT; không dùng hash snapshot làm bằng chứng thông số
  ngoài đời và không nạp chúng vào prompt runtime.
- Đối chiếu tài liệu hãng cho đủ 17 sản phẩm catalog. Bài SQL integration hiện
  so tên, nhóm, giá catalog, socket, loại RAM, form factor, công suất, kích
  thước, GPU clearance và nguồn PSU hãng theo từng sản phẩm; 17/17 khớp snapshot
  đã kiểm tra. Metadata giá bán lẻ của 17/17 sản phẩm cũng khớp nguồn URL, ngày,
  giá, tình trạng và độ khớp SKU. Giá là ảnh chụp cửa hàng ngày 15/12/2026,
  không đại diện giá trung bình thị trường; database hiện có 0 giá thị trường.
- Sửa tên hiển thị hai sản phẩm RAM để ghi đúng SKU và profile XMP. Tài liệu
  hãng cho biết tốc độ 5200/5600 là profile, SPD mặc định là DDR5-4800; board
  Gigabyte được xác nhận hỗ trợ cả XMP và EXPO, board MSI công bố EXPO. Tên
  catalog giờ không ngụ ý mọi CPU/BIOS đều đạt tốc độ profile.
- Đối chiếu lại 16 build đã lưu với catalog bằng cùng hàm tương thích backend:
  0 linh kiện thiếu/sai loại, 0 trường component lạ, 0 cấu hình lỗi/cảnh báo;
  4 build đủ dữ liệu để kết luận tương thích và 12 ở trạng thái `partial` vì
  còn tiêu chí chưa thể kiểm tra. `partial` không được xem là tương thích hoàn
  toàn.
- `npm test`: 83/83; `npm run test:sql-integration`: qua, so 17 sản phẩm và
  metadata bán lẻ, 8 ví dụ AI, xác nhận 0 corpus trong SQL và không có dòng
  nào vượt 10.000. `npm run test:marketplace-integration` qua xác thực, upload,
  tin đăng, lưu tin, đề nghị/tin nhắn, cộng đồng, điều phối, chia sẻ build và
  CSRF; script tự dọn fixture thử nghiệm. `cap:ai-table` dry-run đề xuất xóa 0
  dòng; permission dry-run thành công. API `/health` trả
  `{"ok":true,"service":"pcbuild-api"}`.
- Backup cuối `PCBuildLocal_final_data_audit_20261215T055939Z.bak` nằm ngoài Git,
  dùng `COPY_ONLY`, `COMPRESSION`, `CHECKSUM` và qua `RESTORE VERIFYONLY WITH
  CHECKSUM`. Không đưa cấu hình, mật khẩu, khóa SSH hoặc dữ liệu tài khoản thật
  vào repository.
