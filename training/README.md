# Huấn luyện AI PCBuild

## Adapter lưu trữ, không dùng trong app hiện tại

Runtime hiện dùng LM Studio cho toàn bộ tác vụ AI. Các adapter và dữ liệu train
trong thư mục này được giữ lại để tiếp tục huấn luyện sau; backend khởi chạy riêng
bằng `cd backend` rồi `npm start` và không nạp adapter.

- Model nền: `Qwen/Qwen3.5-2B`.
- Adapter gần nhất từng dùng trước khi chuyển sang LM Studio:
  `training/output/pcbuild-qwen3.5-2b-qlora-v5`.
- Kiểu fine-tune: QLoRA NF4 4-bit; bản v5 tiếp tục từ v4 với learning rate
  `8e-6`, một epoch, train loss `0.689` và validation loss `0.814`.
- Bản v5 đã train trên 139 ví dụ tiếng Việt tổng hợp. V6 và v7 đạt 6/11; v8
  đạt 8/11; v9 đạt 8/11 và v10 đạt 6/11 trên các bộ đánh giá mở rộng, nên cả
  hai chưa được đưa vào app.
- V11 đã train tiếp từ v9 trên 48 ví dụ, 3 epochs, learning rate `2e-6`;
  validation loss cuối `1.756`. Đánh giá hành vi đạt `7/11`: các ca giá,
  tương thích, công suất và JSON scan đạt; còn lỗi về cáp modular, mùi khét,
  model/revision BIOS và DDR5 memory training. V11 chưa được đưa vào app.
- V12 dùng tập corrective 52 ví dụ. Lượt đầu đã lưu checkpoint 12/24 bước ở
  epoch 1 nhưng dừng trước khi hoàn tất; checkpoint nằm tại
  `training/output/pcbuild-qwen3.5-2b-qlora-v12/checkpoint-12`. Checkpoint cũ
  không ghi fingerprint dữ liệu và cấu hình đầy đủ để xác nhận resume an toàn.
  Workflow Colab mới bắt đầu lại từ adapter v11 với tập general hiện tại và
  corrective v12, lưu vào run riêng; checkpoint v12 cũ được giữ nguyên để tham
  khảo, chưa được đánh giá hoặc triển khai.
- V13 đã train trên Google Colab T4 ngày 2026-10-26: 2 epochs, 102 bước, FP16,
  từ v11 trên 255 JSONL nguồn (231 ví dụ còn assistant token sau encoding; 203
  train/28 validation). Train loss `1.659`, validation loss `1.686`. Adapter,
  checkpoint, log và metric nằm trên Drive tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v13-colab/`.
- V14 đã tiếp tục từ v13 trên T4: 6 epochs, 306 bước, train loss `1.516`,
  validation loss tốt nhất `1.5864` so với v13 `1.6861`. Run hoàn tất bình thường;
  adapter và `training_metrics.json` đã được ghi tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v14-colab/checkpoints/final/`.
  Run chọn checkpoint theo validation và không dùng lại behavioral held-out 11
  ca. Bộ test độc lập mới vẫn cần thiết trước khi cân nhắc tích hợp.
- V15 đã tiếp tục từ v14 với micro-batch 2, accumulation 2 (effective batch 4),
  6 epochs/306 bước. Train loss `1.609`, validation loss `1.6381`, tốc độ
  `0.15` bước/giây; VRAM quan sát được khoảng `10.2/15 GiB`. V15 không vượt v14,
  nên giữ v14 làm ứng viên tốt nhất; v15 vẫn được lưu để đối chiếu tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v15-colab/checkpoints/final/`.
- Không dùng hội thoại, ảnh scan hay dữ liệu tài khoản riêng để train.
- Hạn chế: adapter cập nhật lớp ngôn ngữ; vision encoder chưa fine-tune trên ảnh
  linh kiện thật có nhãn. Chưa có đánh giá độ chính xác tổng quát trên ảnh sản phẩm.

SQL/backend vẫn là nguồn có thẩm quyền cho giá, catalog, thông số, công suất,
tương thích và dữ liệu người dùng. Model diễn giải câu hỏi và dữ liệu backend cấp;
không thay thế các phép kiểm tra nghiệp vụ.

## Kết quả đánh giá đã ghi nhận

Các kết quả 7/7 và 5/5 dưới đây là số liệu lịch sử của các lượt đánh giá trước;
không phải kết quả behavioral test của v18. V18 đã cải thiện validation trên
cùng split nhưng held-out test riêng vẫn đang chờ chạy.

- Bài đánh giá hành vi PC: `7/7` trường hợp.
- Smoke test qua API app: `5/5` trường hợp — tóm tắt PSU theo build SQL, từ chối
  đoán giá khi thiếu dữ liệu, giới hạn trợ lý vào chủ đề PC, scan SKU rõ và từ
  chối ảnh nhiều model mơ hồ.
- Bộ scan trên dùng ảnh tổng hợp, không chứng minh khả năng nhận diện trên ảnh
  linh kiện thật. Các bản ghi scan thử được xóa khỏi SQL sau kiểm tra.
- V6–v11 chưa được đưa vào app vì không vượt đầy đủ các ca an toàn và hồi quy.
  V12 chỉ được chọn nếu qua các ca kiểm tra được tăng cường, gồm cáp modular,
  mùi khét, BIOS đúng model/revision, memory training DDR5, JSON scan và các
  hồi quy về giá/công suất/tương thích.
- Đánh giá deterministic trên 11 ca: baseline v11 `7/11`, candidate v13 `7/11`,
  không làm hỏng ca baseline đã đạt nhưng vẫn trượt cáp modular PSU, mùi khét,
  BIOS mainboard và DDR5 memory training. V13 không đủ điều kiện triển khai.

## Môi trường huấn luyện

Workflow ưu tiên trên Google Colab được mô tả bên dưới. Script local vẫn được
giữ để chạy/eval ngoại tuyến nếu muốn; không cần dựng môi trường local để dùng
notebook Colab.

Môi trường `.venv-ai-training` dùng Python 3.11, PyTorch CUDA 12.8,
Transformers 5.20.2, PEFT 0.21.2, Accelerate 1.15.0, bitsandbytes 0.50.2,
FastAPI và Uvicorn. Trên máy đã có môi trường này; cài mới bằng:

```powershell
py -3.11 -m venv .venv-ai-training
.\.venv-ai-training\Scripts\python.exe -m pip install --upgrade pip
.\.venv-ai-training\Scripts\python.exe -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cu128
.\.venv-ai-training\Scripts\python.exe -m pip install -r training\requirements.txt
```

Model nền được tải/cached từ Hugging Face Hub. Lần đầu có thể cần mạng và thời
gian tải đáng kể. Adapter, metrics và checkpoint nằm trong `training/output/`.

## Train và đánh giá lại

Chuẩn bị dữ liệu, train và đánh giá theo các script hiện có:

```powershell
.\.venv-ai-training\Scripts\python.exe training\prepare_dataset.py
.\.venv-ai-training\Scripts\python.exe training\train_qlora.py --epochs 3 --output training\output\pcbuild-qwen3.5-2b-qlora-v3
.\.venv-ai-training\Scripts\python.exe training\evaluate_adapter.py --adapter training\output\pcbuild-qwen3.5-2b-qlora-v3
```

Tiếp tục từ adapter v4:

```powershell
.\.venv-ai-training\Scripts\python.exe training\train_qlora.py --epochs 1 --learning-rate 8e-6 --init-adapter training\output\pcbuild-qwen3.5-2b-qlora-v4 --output training\output\pcbuild-qwen3.5-2b-qlora-v5
```

## Chạy adapter ngoại tuyến để đánh giá

Các lệnh dưới đây chỉ dành cho kiểm tra model trong môi trường train; app và
backend không gọi endpoint này.

```powershell
.\.venv-ai-training\Scripts\python.exe training\serve_adapter.py --host 127.0.0.1 --port 3107
Invoke-RestMethod http://localhost:3107/health
Invoke-RestMethod http://localhost:3107/v1/models
```

Adapter nhận văn bản và ảnh base64 để phục vụ đánh giá ngoại tuyến. Không cấu
hình endpoint này vào `backend/.env` hoặc public cổng `3107`.

Có thể chọn base model và adapter khác để đánh giá; ví dụ với v18 sau khi đã
đưa adapter từ Drive về thư mục cục bộ:

```powershell
.\.venv-ai-training\Scripts\python.exe training\evaluate_adapter.py `
  --base-model Qwen/Qwen3.5-4B `
  --adapter "training\output\pcbuild-qwen3.5-4b-qlora-v18\final" `
  --output "training\output\pcbuild-qwen3.5-4b-qlora-v18\qualitative_eval.json"

.\.venv-ai-training\Scripts\python.exe training\serve_adapter.py `
  --model Qwen/Qwen3.5-4B `
  --adapter "training\output\pcbuild-qwen3.5-4b-qlora-v18\final" `
  --model-name pcbuild-qwen3.5-4b-qlora-v18 --host 127.0.0.1 --port 3107
```

Server chọn FP16/BF16 và giới hạn VRAM theo GPU; endpoint vẫn chỉ dành cho đánh
giá local, không tự đổi provider của app.

## Train detector vision cho linh kiện PC

Detector object-detection là nhánh riêng với adapter ngôn ngữ Qwen. Script
`train_pc_vision.py` nhận dataset YOLO có ba split độc lập `train`, `val`, `test`
và nhãn hộp 5 trường. COCO có thể chuyển bằng `convert_coco_pc.py` nếu có ảnh
và annotation riêng cho cả ba split. Dataset phải có ít nhất bốn loại linh kiện PC được nhận
diện trong bộ alias: CPU, MAINBOARD, GPU, RAM, SSD/storage, PSU, CASE và COOLER.
Script từ chối train nếu không có tập test giữ riêng hoặc nhãn không hợp lệ.

Cài dependency vision riêng trong môi trường training:

```powershell
.\.venv-ai-training\Scripts\python.exe -m pip install -r training\vision-requirements.txt
```

Khi có dataset đã gán nhãn và quyền sử dụng phù hợp:

```powershell
.\.venv-ai-training\Scripts\python.exe training\convert_coco_pc.py `
  --train-json "C:\pcvision\annotations\instances_train.json" `
  --train-images "C:\pcvision\train" `
  --val-json "C:\pcvision\annotations\instances_val.json" `
  --val-images "C:\pcvision\val" `
  --test-json "C:\pcvision\annotations\instances_test.json" `
  --test-images "C:\pcvision\test" `
  --output training\data\pc-components-yolo

.\.venv-ai-training\Scripts\python.exe training\train_pc_vision.py `
  --data training\data\pc-components-yolo\data.yaml `
  --dataset-source "<nguon dataset>" `
  --dataset-license "<license>" `
  --model yolo26n.pt --epochs 80 --imgsz 640 --batch 8 --device 0
```

Kết quả held-out test và thông tin license được ghi trong
`training/output/pcbuild-pcparts-yolo26n/vision_metrics.json`; trọng số tốt nhất
được lưu tại `training/output/pcbuild-pcparts-yolo26n/weights/best.pt`. `serve_adapter.py`
sẽ tự nạp detector này trên CPU và đưa loại linh kiện dự đoán cho Qwen làm gợi ý;
Qwen vẫn phải đọc ảnh và catalog SQL để xác nhận SKU. Nếu file trọng số chưa có,
app tiếp tục dùng model ảnh nền Qwen.

Hiện trong repository chỉ có ba ảnh minh họa GPU và không có nhãn detection cho
CPU/mainboard/RAM/SSD/PSU/case/tản nhiệt. Chưa train detector đa loại từ các ảnh
đó vì tập đó không đủ đại diện và sẽ dễ học thuộc ảnh GPU thay vì nhận diện linh
kiện PC tổng quát. Hãy cung cấp dataset YOLO/COCO có nhãn và license rõ để chạy
training thật.

## Google Colab

### VS Code Colab kernel và notebook v27

Trong VS Code, cài extension `google.colab`, mở
`PCBUILD_Colab_QLoRA_v27_OpenParts.ipynb`, rồi chọn **Select Kernel → Colab →
Auto Connect**. Đăng nhập Google trong VS Code nếu được yêu cầu và chọn runtime
có GPU. Chạy notebook theo thứ tự: cell đầu mount Google Drive, cell tiếp theo
xác minh bundle và hướng dẫn dùng **Upload to Colab** nếu runtime chưa có bundle.
Cell GPU kiểm tra Colab và Drive trước khi tiếp tục, nên kernel local sẽ bị từ
chối.

V27 khởi tạo từ adapter v11 đã có trong bundle, không phụ thuộc vào một run v25
trên Drive. Run dùng 2.374 prompt (374 ví dụ PCBUILD đã rà soát và 2.000 ví dụ
PC-parts có context), tối đa 6 epochs, QLoRA NF4 và batch benchmark theo VRAM. Checkpoint được
mirror lên Drive tại
`MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v27-open-parts-colab-intensive/`
để có thể resume. Run chỉ vượt quality gate khi `eval_loss < 0.5`; đây là mục
tiêu cần đo trên Colab, không phải kết quả đã đạt. Adapter vẫn là artifact
offline và không được đưa vào app chỉ dựa trên validation loss.

Hai notebook tách riêng huấn luyện adapter ngôn ngữ và detector ảnh:

- [PCBUILD_Colab_QLoRA.ipynb](./PCBUILD_Colab_QLoRA.ipynb) gộp 203 ví dụ
  general hiện tại với 52 ví dụ corrective v12, kiểm tra prompt trùng, fine-tune
  2 epoch từ adapter v11, rồi so sánh baseline/candidate trên 11 ca hành vi cố
  định. Kết quả 11/11 chỉ đủ điều kiện review thủ công; notebook không tự đổi
  model runtime. Notebook đã chạy và lưu ở
  [Google Drive](https://colab.research.google.com/drive/1Z6UWxG-gQJPzmE0ZvAjpkhja1Cc9OFF_).
- [PCBUILD_Colab_QLoRA_Continue.ipynb](./PCBUILD_Colab_QLoRA_Continue.ipynb)
  tiếp tục từ v13, dùng early stopping theo validation loss và không gọi lại bộ
  behavioral held-out đã dùng để đánh giá v13.
- [PCBUILD_Colab_QLoRA_v15.ipynb](./PCBUILD_Colab_QLoRA_v15.ipynb) tiếp tục từ
  adapter v14 với micro-batch 2 và gradient accumulation 2, giữ effective batch
  4. Script mới giới hạn model placement ở khoảng 90% VRAM và 10 GiB CPU để chừa
  headroom; nếu T4 báo OOM, giảm micro-batch trong một run mới. Notebook nhận
  bundle qua VS Code Colab Explorer (`Upload to Colab`), xác minh SHA-256 rồi
  sao chép bundle vào Drive trước khi giải nén. Kết quả v15 không được chọn do
  validation kém hơn v14; v16 kiểm tra batch-size tối đa cho 2B và cũng không
  vượt v14. Theo yêu cầu train thêm ứng viên lớn hơn, v17 thử Qwen3.5-4B.
- [PCBUILD_Colab_QLoRA_v16.ipynb](./PCBUILD_Colab_QLoRA_v16.ipynb) đã train từ
  v14 với micro-batch 4, accumulation 1, effective batch 4. Lượt T4 hoàn tất
  6 epochs/306 bước không OOM; VRAM đạt khoảng `13.87/15 GiB` (~92%) và RAM hệ
  thống khoảng `4.4/12.67 GiB` (~35%). Validation loss tốt nhất `1.6272`, kém v14
  (`1.5864`), nên giữ v14 làm ứng viên tốt nhất. Micro-batch 4 đã gần giới hạn
  VRAM thực tế của T4; không tăng batch thêm. RAM hệ thống còn trống không cần
  ép sử dụng: tập dữ liệu đã encode nhỏ, dùng thêm RAM không làm train nhanh
  hơn. Muốn tăng chất lượng cần dữ liệu PC có nhãn và held-out test mới.
- [PCBUILD_Colab_QLoRA_v17.ipynb](./PCBUILD_Colab_QLoRA_v17.ipynb) train mới
  Qwen3.5-4B Instruct bằng QLoRA NF4 từ weights nền: 6 epochs/306 bước,
  micro-batch 1 × accumulation 4, learning rate `1e-5`. Train loss `1.2668`,
  validation loss `0.9822` (v14 2B: `1.5864`), runtime `4793` giây, tốc độ
  `0.064` bước/giây. VRAM quan sát khoảng `9.72/15 GiB`; adapter và metrics đã
  xác nhận tại `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-4b-qlora-v17-colab/checkpoints/final/`.
  Đây là baseline 4B trước run v18, chưa phải xác nhận tổng quát hóa. Cần đánh
  giá behavior độc lập trước khi chọn bất kỳ adapter nào thay runtime.
- [PCBUILD_Colab_QLoRA_v18.ipynb](./PCBUILD_Colab_QLoRA_v18.ipynb) tiếp tục
  adapter v17 với micro-batch 2 × accumulation 2 (effective batch 4), learning
  rate `3e-6`. Sau khi quota Colab được cấp lại, run đã resume từ
  `checkpoint-40` trên T4 và kết thúc ở global step `160/306` (epoch `3.137`)
  theo early stopping. Dataset có 231 ví dụ sau encoding, gồm 203 train và 28
  validation. Run dùng FP16, QLoRA NF4 4-bit; train loss `0.7056`, best
  validation loss `0.8902`, train runtime `1789` giây (`0.067` bước/giây). V18
  thấp hơn v17 (`0.9822`) và v14 (`1.5864`) trên cùng split. Adapter tốt nhất,
  checkpoint và metrics được ghi tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-4b-qlora-v18-mb2-colab/checkpoints/final/`;
  adapter v17 vẫn được giữ nguyên.
  So sánh này chỉ dùng validation split; v18 chưa chạy held-out behavioral
  test, vì vậy vẫn là ứng viên offline và chưa được tích hợp vào app.
- [PCBUILD_Colab_QLoRA_v20.ipynb](../PCBUILD_Colab_QLoRA_v20.ipynb) thử direct-answer
  refinement từ adapter v18. Lượt đầu với micro-batch 2 dừng ở bước 0/90 do
  CUDA OOM. Bản retry micro-batch 1 × accumulation 4 (effective batch 4),
  learning rate `2e-6`, đã hoàn tất 90 bước/2 epochs trên Tesla T4. Sau encoding,
  run có 202 ví dụ (178 train/24 validation), train loss `0.6957`, best validation
  loss `0.9459`; adapter và metrics nằm tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-4b-qlora-v20-direct-answer-mb1-colab/checkpoints/final/`.
  V18 có 231 ví dụ encoded, nên validation membership khác và loss không thể
  so sánh trực tiếp. Notebook dùng 203 ví dụ general và 52 corrective trước
  encoding; suffix trả lời trực tiếp làm thay đổi số ví dụ còn assistant token
  sau truncation. Held-out behavioral evaluation chưa hoàn tất: lần trước cell
  đánh giá lỗi vì Pillow 12.3.0 không khớp binary runtime 11.3.0. Notebook v20
  hiện dùng AutoTokenizer cho các ca text-only, tránh nạp image processor/Pillow;
  cần chạy lại cell evaluation. Adapter v20 vẫn là ứng viên offline, chưa được
  tích hợp vào app.
- [PCBUILD_Colab_QLoRA_v21_2B_LowMem.ipynb](../PCBUILD_Colab_QLoRA_v21_2B_LowMem.ipynb)
  là run kế tiếp cho máy cấu hình thấp: chạy trên Google T4, dùng base
  `Qwen/Qwen3.5-2B`, seed adapter v11, QLoRA NF4 4-bit, micro-batch 1 ×
  accumulation 4, gradient checkpointing và tối đa 2 epochs. Run không thêm
  suffix prompt nên giữ nguyên 255 ví dụ trước encoding; output/checkpoint lưu
  trong Drive dưới tên v21 riêng. Colab đã trả `QUALITATIVE 11/11` sau khi
  evaluator được sửa để nhận cách diễn đạt BIOS tương đương và không tính cụm
  cấm khi câu trả lời phủ định cụm đó. Report được ghi tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v21-lowmem-colab/qualitative_eval.json`.
  Kiểm tra mở rộng tại máy RTX 4050 chạy 52 tình huống/56 lượt; sau khi đọc lại
  toàn bộ câu trả lời, có 35 đạt, 8 một phần và 13 lỗi. Các lỗi chính là trộn
  margin PSU, coi `recommendedPsuW` là mức của hãng khi `manufacturerMinimumW`
  null, cùng hướng dẫn cắt điện ngay trong DDR5 memory training. V21 không đạt
  gate mở rộng, vẫn là artifact offline và chưa tích hợp runtime. Report thô
  cùng phần review được lưu tại
  `evaluation_reports/pcbuild_v21_extended_20261104T174956Z.json`.
- [PCBUILD_Colab_QLoRA_v22_2B_LowMem.ipynb](../PCBUILD_Colab_QLoRA_v22_2B_LowMem.ipynb)
  tạo ứng viên mới từ seed v11 trên Google Colab T4, giữ Qwen3.5-2B QLoRA NF4
  4-bit, micro-batch 1 và effective batch 4. Run thêm 27 corrective examples
  trong `data/pc_safety_v13.jsonl` vào 203 general + 52 corrective v12, tổng
  282 ví dụ trước encoding. Bộ evaluation mở rộng v21 không được gộp vào train;
  sau khi tải adapter về cần chạy lại bộ regression và một holdout mới. Notebook
  chưa được chạy vì Colab runtime chưa nhận bundle ở `/content`; không có
  checkpoint v22. Adapter vẫn offline, chưa tích hợp runtime.
- [PCBUILD_Colab_QLoRA_v23_2B_GpuOptimized.ipynb](../PCBUILD_Colab_QLoRA_v23_2B_GpuOptimized.ipynb)
  là notebook mới sau khi rà soát bốn notebook cũ và toàn bộ pipeline train.
  V23 bắt đầu từ v11 vì v21 trượt suite mở rộng và v22 chưa chạy; dùng Qwen3.5-2B
  NF4 4-bit, giữ footprint phù hợp inference 6 GB. System prompt train được rút
  gọn nhưng giữ ràng buộc SQL/PSU/an toàn: với tokenizer local, 346/346 ví dụ còn
  assistant target ở `max_length=768`; bản 282 mẫu trước v14 cũng không bị cắt.
  Trong 72 mẫu `pc_safety_corrections.jsonl`, 8 PSU prompt có số liệu khác nhau
  nhưng cùng đáp án số cố định; v23 loại chúng và dùng 64 mẫu đã rà soát từ v14.
  Trước train, notebook benchmark micro-batch 1/2/4/8 (tối đa 16 trên GPU lớn)
  cùng chế độ gradient checkpointing, chọn throughput token/giây cao nhất dưới
  ngưỡng 86% VRAM; effective batch tự chọn theo GPU, group theo độ dài, dùng hai
  DataLoader workers/prefetch, log mỗi 5 bước và save/eval mỗi 16 bước. Notebook
  ghi VRAM peak và telemetry `nvidia-smi` trong lúc train; không khẳng định GPU
  luôn ở 100% vì Colab GPU/runtime thay đổi. Bundle v23 chỉ chứa bốn nguồn dữ liệu
  đã chọn và system prompt v23; evaluation suites vẫn nằm ngoài gói. Lượt Colab
  T4 đã hoàn tất nhưng chỉ đạt `QUALITATIVE 6/11`. PSU, giá SQL và hai ca scan
  đạt; mismatch socket, pinout cáp modular, BIOS và DDR5 còn thiếu/sai ý. Câu mùi
  khét khuyên dừng và ngắt điện an toàn nhưng thiếu từ “kỹ thuật viên” mà checker
  yêu cầu. Report nằm tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v23-gpu-optimized-colab/qualitative_eval_v23.json`.
  V23 chưa đạt gate; adapter tiếp tục là artifact offline.
- [PCBUILD_Colab_QLoRA_v24_2B_SafetyRepair.ipynb](../PCBUILD_Colab_QLoRA_v24_2B_SafetyRepair.ipynb)
  là lượt fine-tune sửa lỗi từ adapter v23 trên Google GPU, không dùng GPU laptop.
  Notebook dùng lại bundle v23 đã lưu trên Drive, giữ 346 ví dụ replay và thêm 20
  correction prompts mới; tổng 366 prompt. T4 dùng effective batch 4, learning
  rate `5e-7`, 2 epoch và batch benchmark với ngưỡng VRAM 82%. System prompt v24
  yêu cầu báo mismatch đã biết trước khi nêu linh kiện thiếu, đồng thời ghi rõ
  pinout/model PSU, model/revision BIOS, hướng dẫn memory training và bước gọi kỹ
  thuật viên khi có nguy cơ điện. Suite 56 lượt và fresh holdout 22 lượt không
  nằm trong train. V24 đã chạy trên T4 và đạt `QUALITATIVE 9/11`. Câu JSON
  ambiguous scan trong output hiển thị hợp lệ nhưng bị checker báo trượt; BIOS
  thiếu câu từ chối đoán/flash. Report nằm tại
  `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v24-safety-repair-colab/qualitative_eval_v24.json`.
  V24 chưa được dùng trong app.
- [PCBUILD_Colab_QLoRA_v25_2B_BiosRepair.ipynb](../PCBUILD_Colab_QLoRA_v25_2B_BiosRepair.ipynb)
  là lượt repair ngắn từ adapter v24: 8 ví dụ BIOS mới, tổng 374 prompt, 1 epoch,
  learning rate `3e-7`, T4 effective batch 4 và ngưỡng benchmark VRAM 82%.
  Notebook nhúng correction data/prompt, dùng lại bundle v23 và adapter v24 trên
  Drive nên không cần upload ZIP lớn mới. Notebook kiểm tra riêng JSON scan theo
  schema; suite 56 lượt và holdout 22 lượt vẫn ngoài train. V25 chưa chạy; phải
  chạy qualitative, suite mở rộng và holdout trước khi chọn ứng viên.
- Có thể mở notebook QLoRA trong VS Code với extension Colab, nhưng phải chọn
  kernel Colab remote T4; kernel Python local không có `google.colab` hoặc
  Google Drive mount. Khi một run bị ngắt, kết nối lại runtime T4 và chạy các
  cell theo thứ tự. Cell train kiểm tra checkpoint Drive mới nhất và trạng thái
  checkpoint trước khi resume; nếu adapter cuối đã có metrics, cell sẽ bỏ qua
  train trùng. Cell so sánh validation không thay thế held-out behavioral test.
- [PCBUILD_Colab_Vision.ipynb](./PCBUILD_Colab_Vision.ipynb) yêu cầu dataset
  YOLO có train/val/test riêng cùng source/license. Repository hiện chưa có
  dataset phù hợp nên chưa train detector. Notebook đã lưu ở
  [Google Drive](https://colab.research.google.com/drive/1iIfipPRt4qfIJ4c8wOUcBqli61BRPadu).

Tạo gói source để upload lần đầu:

```powershell
py -3.11 training\make_colab_bundle.py --output training\colab-bundles\pcbuild-colab-bundle-v23.zip
```

Gói gồm các script offline train/eval và dataset được chọn: `pc_sft.jsonl`,
corrective v12/v13/v14, system prompt v23 và adapter seed v11. Gói loại bộ PSU
cũ có nhãn số không khớp, evaluation suites, `.env`, dữ liệu người dùng và
checkpoint không liên quan. Upload qua VS Code Colab Explorer tới
`/content/pcbuild-colab-bundle-v23.zip`, sau đó chọn môi trường Google Colab có
GPU và chạy notebook. Notebook kết nối Google Drive và lưu kết quả tại
`MyDrive/PCBUILD/runs/`. Train chạy trên ổ tạm Colab để nhanh; checkpoint QLoRA
được mirror mỗi 8 bước, log/heartbeat ghi mỗi bước, và notebook tự resume khi
chạy lại nếu fingerprint dữ liệu, seed adapter và cấu hình khớp. Detector lưu
`last.pt`, `best.pt`, log và metric trực tiếp trong Drive để resume theo epoch.

Không dùng paid LLM API, Hugging Face token hay tracker bên thứ ba. Colab vẫn
có thể giới hạn GPU/thời gian theo quota hoặc gói Google; model Qwen public được
tải từ Hugging Face. Adapter và detector tiếp tục là artifact offline, không
được nạp bởi app/backend hiện tại. Bộ 11 ca hành vi và held-out test của detector
không được dùng làm training data.

