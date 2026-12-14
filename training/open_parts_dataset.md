# Bộ dữ liệu tham khảo bổ sung về linh kiện PC

Tập dữ liệu này tách riêng tham khảo linh kiện khỏi catalog vận hành. Các bản
ghi `reference` được nhập vào `dbo.du_lieu_ai` để backend có thể lấy một số dòng
làm ngữ cảnh tham khảo cho LM Studio. Các dòng `training` cũng được lưu trong
SQL để đối chiếu nguồn, nhưng không được nạp vào suy luận runtime. Không loại
nào thay thế catalog SQL về giá, tồn kho, tương thích hoặc thông số dùng để tạo
build.

## Dữ liệu đã tạo

- `training/data/external_parts_2026/pc_parts_reference_full.jsonl`: bản ghi linh
  kiện đã loại trùng và bỏ trường giá; bản ghi SQL giữ hash và nguồn gốc tương
  ứng để phát hiện thay đổi dữ liệu.
- `training/data/pc_external_parts_sft_2026.jsonl`: 2.000 ví dụ SFT tiếng Việt,
  có ngữ cảnh xác định để dùng trên Colab.
- `training/data/external_parts_2026/manifest.json`: commit nguồn đã ghim, số
  bản ghi, nội dung bị loại, mã SHA-256 và tóm tắt quá trình biến đổi.
- `training/data/external_parts_2026/licenses/`: bản sao giấy phép của các
  nguồn dữ liệu.

Tập tham khảo có 45.525 bản ghi: giữ lại 45.428 dòng có nguồn từ
PCPartPicker và 97 dòng TechFuelHQ có liên kết. Bộ 2.000 ví dụ SFT lấy mẫu cân
bằng theo nhóm gồm 1.903 dòng PCPartPicker và toàn bộ 97 dòng TechFuelHQ có URL
nguồn cho từng bản ghi. Loại 29 dòng TechFuelHQ không có URL nguồn riêng. Có
chín nhóm: CPU, tản nhiệt CPU, bo mạch chủ, RAM, lưu trữ, GPU, PSU, case và quạt
case.

Loại mọi trường có tên chứa `price` hoặc `cost`. Tập cũng không giữ xếp hạng
hiệu năng, mục đích sử dụng và ghi chú biên tập của TechFuelHQ. Prompt SFT đánh
dấu từng bản ghi là ngữ cảnh tham khảo tĩnh; câu trả lời hướng model về SQL để
lấy catalog hiện hành, giá và tương thích. Tập này tăng lượng dữ liệu nhưng
không làm nguồn trở nên có thẩm quyền; dữ liệu gốc vẫn có thể thiếu hoặc sai.

Không dùng bản ghi tài khoản, hội thoại, ảnh quét, prompt của bộ đánh giá hoặc
ảnh người dùng. Các bộ kiểm tra hành vi và thị giác độc lập tiếp tục nằm ngoài
tập huấn luyện.

## Nguồn và ghi công

1. `docyx/pc-part-dataset`, commit đã ghim
   `c52a04ca9465c83997ed335f7767b09a2005dd26`, repository có giấy phép MIT.
   Ảnh chụp dữ liệu công bố cập nhật lần cuối ngày 2025-07-23 và được mô tả là
   thu thập từ PCPartPicker. Chỉ dùng chín nhóm linh kiện ở trên, bỏ trường
   giá/chi phí, dòng không có thông số và bản ghi trùng nhau sau khi bỏ giá.
   Bản sao giấy phép repository được giữ cục bộ; hãy xem điều khoản của trang
   nguồn gốc trước khi phân phối lại hoặc dùng cho mục đích thương mại bên ngoài.
2. `iBlessi/pc-builder-parts` / TechFuelHQ, commit đã ghim
   `bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304`, giấy phép CC BY 4.0. Ghi công:
   “TechFuelHQ PC Builder Parts Dataset (CC BY 4.0),
   https://techfuelhq.com/tools/pc-builder/”. Chỉ dùng bản ghi có URL nguồn riêng,
   bỏ trường biên tập và không dùng dữ liệu này thay cho SQL.

Nguồn gốc: https://github.com/docyx/pc-part-dataset và
https://github.com/iBlessi/pc-builder-parts

## Tạo lại dữ liệu

Run from the repository root:

```bash
python training/prepare_open_parts_dataset.py --sft-sample-size 2000 --seed 20261115
```

Script tải các ảnh chụp đã ghim rồi ghi tập tham khảo thô, tệp SFT JSONL, giấy
phép và manifest. Có thể truyền tệp SFT cho
`training/prepare_colab_dataset.py` bằng `--additional-corrections`; notebook
Colab v27 đã phiên bản hóa dùng tệp này mà không sửa notebook v26 hiện có.

## Giới hạn

- Tập dữ liệu lớn hơn là ảnh chụp năm 2025, không phải catalog giá tiếng Việt.
- Nguồn năm 2026 có 126 mục được tuyển chọn, nhưng chỉ 97 mục có liên kết riêng
  tới nguồn; quy tắc tương thích suy đoán và xếp hạng biên tập đã được loại bỏ.
- Đây là dữ liệu chữ/thông số, không phải tập ảnh có nhãn để huấn luyện detector.
- Hash và nguồn gốc chứng minh nội dung khớp ảnh chụp đã ghim; chúng không chứng
  minh từng thông số còn đúng với phiên bản sản phẩm hoặc thị trường hiện tại.
- Nhiều dòng hơn không đảm bảo model trả lời tốt hơn. Hãy chạy riêng bộ đánh giá
  hành vi độc lập và giữ câu trả lời thực tế trong ứng dụng dựa trên SQL hiện hành.
