"""Create a Colab-only v27 notebook with an intensive run and validation-loss gate."""

from __future__ import annotations

import argparse
import hashlib
import json
import tempfile
import zipfile
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = REPO_ROOT / "PCBUILD_Colab_QLoRA_v26_2B_BiosRepair.ipynb"
DEFAULT_BUNDLE = REPO_ROOT / "training" / "colab-bundles" / "pcbuild-colab-bundle-v27-open-parts.zip"
DEFAULT_OUTPUT = REPO_ROOT / "PCBUILD_Colab_QLoRA_v27_OpenParts.ipynb"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _cell_source(notebook: dict[str, Any], index: int) -> str:
    return "".join(notebook["cells"][index].get("source", []))


def _set_cell_source(notebook: dict[str, Any], index: int, source: str) -> None:
    notebook["cells"][index]["source"] = source.splitlines(keepends=True)


def _replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise ValueError(f"Expected exactly one {label}; found {count}")
    return text.replace(old, new, 1)


def _replace_all(text: str, old: str, new: str, label: str, minimum: int = 1) -> str:
    count = text.count(old)
    if count < minimum:
        raise ValueError(f"Expected at least {minimum} {label}; found {count}")
    return text.replace(old, new)


def _validate_bundle(bundle_path: Path, bundle_hash: str) -> dict[str, Any]:
    with zipfile.ZipFile(bundle_path) as archive:
        manifest = json.loads(archive.read("COLAB_BUNDLE_MANIFEST.json"))
        required_training = "training/data/pc_external_parts_sft_2026.jsonl"
        required_reference = "training/data/external_parts_2026/pc_parts_reference_full.jsonl"
        if required_training not in manifest.get("included_training_data", []):
            raise ValueError("v27 bundle does not declare the external SFT corpus")
        if required_reference not in manifest.get("included_reference_data", []):
            raise ValueError("v27 bundle does not declare the full reference corpus")
        for name, expected_hash in manifest["files"].items():
            if hashlib.sha256(archive.read(name)).hexdigest() != expected_hash:
                raise ValueError(f"Bundle file checksum mismatch: {name}")
        if hashlib.sha256(bundle_path.read_bytes()).hexdigest() != bundle_hash:
            raise ValueError("Bundle file SHA-256 changed during notebook generation")
        return manifest


def generate_notebook(
    source_path: Path = DEFAULT_SOURCE,
    bundle_path: Path = DEFAULT_BUNDLE,
    output_path: Path = DEFAULT_OUTPUT,
) -> dict[str, Any]:
    if not source_path.is_file():
        raise FileNotFoundError(f"Source notebook is missing: {source_path}")
    if not bundle_path.is_file():
        raise FileNotFoundError(f"v27 bundle is missing: {bundle_path}")
    original_bytes = source_path.read_bytes()
    notebook = json.loads(original_bytes.decode("utf-8"))
    bundle_hash = sha256_file(bundle_path)
    manifest = _validate_bundle(bundle_path, bundle_hash)

    source = _cell_source(notebook, 0)
    source = _replace_once(source, "# PCBUILD QLoRA v26: continue BIOS repair from v25, Colab GPU", "# PCBUILD QLoRA v27: add open PC-parts data, Colab GPU", "v26 title")
    source = _replace_once(source, "Tiếp tục fine-tune từ adapter v25 trên cùng bộ dữ liệu đã kiểm tra; chạy riêng trong thư mục v26 và giữ nguyên v25.", "Tiếp tục từ adapter v11 có trong bundle với dữ liệu PCBUILD và PC-parts bổ sung; notebook v26 và output cũ được giữ nguyên.", "v26 introduction")
    _set_cell_source(notebook, 0, source)

    source = _cell_source(notebook, 2)
    old_bundle = "pcbuild-colab-bundle-v23.zip"
    new_bundle = bundle_path.name
    source = _replace_all(source, old_bundle, new_bundle, "v23 bundle filenames", minimum=3)
    source = _replace_once(source, "c93f19232405dd8772fe0d0da184ab66a9eabe30a593b7b3f3d34decd0e7c68c", bundle_hash, "v23 bundle hash")
    source = _replace_all(source, "v23 bundle", "v27 open-parts bundle", "v23 bundle labels")
    _set_cell_source(notebook, 2, source)

    source = _cell_source(notebook, 3)
    source = _replace_once(
        source,
        "## Google GPU và cấu hình repair ngắn\n\nChọn kernel Colab GPU. V26 tiếp tục từ adapter v25 tối đa 6 epochs với early stopping, T4 dùng effective batch 4 và benchmark micro-batch dưới ngưỡng 82% VRAM. Toàn bộ train chạy trên GPU Google.",
        "## Kết nối Google Colab và cấu hình train v27\n\nTrong VS Code, chọn **Select Kernel → Colab → Auto Connect** bằng extension Google Colab, đăng nhập Google trong VS Code nếu được yêu cầu, rồi chọn runtime có GPU. Không chọn `.venv-ai-training` hoặc kernel laptop. Notebook mount Google Drive ở cell đầu; cell GPU sẽ dừng nếu không thấy môi trường Colab và thư mục Drive đã mount. V27 khởi tạo từ adapter v11 có trong bundle, dùng 2.374 ví dụ, tối đa 6 epochs, early stopping và benchmark micro-batch theo VRAM. Mỗi checkpoint được sao lưu lên Drive để có thể resume.",
        "v26 GPU cell",
    )
    _set_cell_source(notebook, 3, source)

    source = _cell_source(notebook, 4)
    source = _replace_once(
        source,
        "import subprocess\nimport sys\nimport torch\n\nif not torch.cuda.is_available():",
        "import subprocess\nimport sys\nfrom pathlib import Path\n\nimport torch\n\nCOLAB_DRIVE = Path(\"/content/drive/MyDrive\")\nif (\"google.colab\" not in sys.modules or not Path(\"/content\").is_dir() or not COLAB_DRIVE.is_dir()):\n    raise RuntimeError(\"Google Colab with Google Drive mounted is required; this notebook refuses to use a local GPU.\")\n\nif not torch.cuda.is_available():",
        "Colab-only GPU guard",
    )
    source = _replace_once(
        source,
        "TRAIN_EPOCHS = 6",
        "TRAIN_EPOCHS = 6\nTARGET_VALIDATION_LOSS = 0.5",
        "six-epoch run and validation target",
    )
    _set_cell_source(notebook, 4, source)

    _set_cell_source(
        notebook,
        5,
        "## Dữ liệu training và đánh giá\n\n"
        "V27 kết hợp 374 ví dụ general/correction đã rà soát với 2.000 ví dụ mới sinh theo mẫu có context từ 45.428 bản ghi PCPartPicker đã lọc/khử trùng và 97 bản ghi TechFuelHQ có source URL. Tổng là 2.374 prompt duy nhất qua tối đa 6 epochs; chọn checkpoint theo validation loss và yêu cầu loss tốt nhất dưới 0,5. Giá bị loại khỏi dữ liệu; prompt ghi rõ đây là tham khảo tĩnh, không phải SQL. Suite 56 lượt và fresh holdout 22 lượt vẫn nằm ngoài training.\n",
    )

    source = _cell_source(notebook, 6)
    source = _replace_once(source, 'DATA_FILE = TRAINING / "data" / "pc_colab_sft_v25.jsonl"', 'DATA_FILE = TRAINING / "data" / "pc_colab_sft_v27_open_parts.jsonl"', "v27 dataset output path")
    marker = '    "--additional-corrections", str(SAFETY_V16_PATH),\n    "--system-prompt-file", str(SYSTEM_PROMPT_FILE),'
    replacement = (
        '    "--additional-corrections", str(SAFETY_V16_PATH),\n'
        '    "--additional-corrections", str(TRAINING / "data" / "pc_external_parts_sft_2026.jsonl"),\n'
        '    "--system-prompt-file", str(SYSTEM_PROMPT_FILE),'
    )
    source = _replace_once(source, marker, replacement, "external SFT input")
    source = _replace_once(source, 'assert len(rows) == 374, f"Expected 374 unique rows, found {len(rows)}"', 'assert len(rows) == 2374, f"Expected 2374 unique rows, found {len(rows)}"', "merged row assertion")
    source = _replace_once(source, 'assert len({" ".join(row["messages"][1]["content"].split()).casefold() for row in rows}) == len(rows)', 'assert len({" ".join(row["messages"][1]["content"].split()).casefold() for row in rows}) == len(rows)\nassert sum(row.get("source") == "pc_external_parts_sft_2026" for row in rows) == 2000', "external row-count assertion")
    source = _replace_once(source, 'RUN_NAME = "pcbuild-qwen3.5-2b-qlora-v26-bios-repair-colab"', 'RUN_NAME = "pcbuild-qwen3.5-2b-qlora-v27-open-parts-colab-intensive"', "unique intensive v27 run name")
    source = _replace_once(
        source,
        '    "epochs": TRAIN_EPOCHS,\n    "learning_rate": 3e-7,',
        '    "epochs": TRAIN_EPOCHS,\n    "target_validation_loss": TARGET_VALIDATION_LOSS,\n    "learning_rate": 3e-7,',
        "validation loss target in run manifest",
    )
    source = _replace_all(source, "v24 adapter", "v25 adapter", "parent adapter error label", minimum=1)
    source = _replace_all(source, "v24 training metrics", "v25 training metrics", "parent metrics error label")
    source = _replace_once(
        source,
        'PARENT_RUN_NAME = "pcbuild-qwen3.5-2b-qlora-v25-bios-repair-colab"\nPARENT_RUN_DRIVE = DRIVE_ROOT / "runs" / PARENT_RUN_NAME\nSEED_ADAPTER = PARENT_RUN_DRIVE / "checkpoints" / "final"',
        "PARENT_RUN_NAME = BASELINE_RUN_NAME\nSEED_ADAPTER = BASELINE_ADAPTER",
        "self-contained v11 seed adapter",
    )
    source = _replace_once(
        source,
        'if not (SEED_ADAPTER / "adapter_model.safetensors").is_file():\n    raise FileNotFoundError(f"Completed v25 adapter missing from Google Drive: {SEED_ADAPTER}")\nif not (SEED_ADAPTER / "training_metrics.json").is_file():\n    raise FileNotFoundError(f"v25 training metrics missing from Google Drive: {SEED_ADAPTER}")',
        'if not (SEED_ADAPTER / "adapter_model.safetensors").is_file():\n    raise FileNotFoundError(f"v11 seed adapter missing from verified bundle: {SEED_ADAPTER}")\nif not (SEED_ADAPTER / "training_metrics.json").is_file():\n    raise FileNotFoundError(f"v11 seed metrics missing from verified bundle: {SEED_ADAPTER}")',
        "v11 seed artifact checks",
    )
    _set_cell_source(notebook, 6, source)

    source = _cell_source(notebook, 7)
    source = _replace_once(source, "V25 đã hoàn tất một epoch. V26 tiếp tục từ adapter v25, giữ riêng mọi output/checkpoint và không đưa held-out suites vào train.", "V27 bắt đầu từ adapter v11 có trong bundle với dữ liệu PC-parts mới; output/checkpoint riêng và held-out suites không đưa vào train.", "seed adapter summary")
    _set_cell_source(notebook, 7, source)

    source = _cell_source(notebook, 8)
    source = _replace_once(source, "v24 parent validation loss", "v11 seed validation loss", "seed validation label")
    _set_cell_source(notebook, 8, source)

    source = _cell_source(notebook, 9)
    source = _replace_once(source, "## Train v26: tiếp tục BIOS repair từ v25\n\nTiếp tục từ adapter v25 trên GPU Colab, learning rate 3e-7, tối đa 6 epochs với early stopping. T4 dùng effective batch 4 và benchmark micro-batch dưới ngưỡng 82% VRAM. Output/checkpoint lưu riêng để không ghi đè v24.", "## Train v27: mở rộng dữ liệu PC-parts\n\nKhởi tạo từ adapter v11 có trong bundle, train trên Google GPU với 2.374 ví dụ, learning rate 3e-7 và tối đa 6 epochs; early stopping giữ checkpoint validation tốt nhất. T4 benchmark micro-batch dưới ngưỡng 82% VRAM, checkpoint được mirror lên Google Drive để resume. Run chỉ đạt mục tiêu khi best validation loss < 0,5. Output riêng không ghi đè v25, v26 hay run v27 cũ.", "v26 training instructions")
    _set_cell_source(notebook, 9, source)

    source = _cell_source(notebook, 10)
    source = _replace_once(source, "No complete checkpoint; continuing from the v24 2B adapter.", "No complete checkpoint; starting from the bundled v11 2B adapter.", "seed checkpoint message")
    _set_cell_source(notebook, 10, source)

    source = _cell_source(notebook, 12)
    source = _replace_all(source, "V26_METRICS", "V27_METRICS", "v26 metrics variable")
    source = _replace_all(source, "v26 best validation loss", "v27 best validation loss", "v26 metrics label")
    source = _replace_all(source, "v26 encoded examples", "v27 encoded examples", "v26 encoded count label")
    source = _replace_all(source, "v26 data fingerprint", "v27 data fingerprint", "v26 fingerprint label")
    source = _replace_once(
        source,
        'print("Validation loss only selects a checkpoint; it does not replace the held-out behavior evaluation.")',
        'print(f"Required best validation loss: < {TARGET_VALIDATION_LOSS:.2f}")\nprint("Validation loss only selects a checkpoint; it does not replace the held-out behavior evaluation.")',
        "validation target report",
    )
    _set_cell_source(notebook, 12, source)

    source = _cell_source(notebook, 13)
    source = _replace_once(source, "qualitative_eval_v26.json", "qualitative_eval_v27.json", "v27 evaluation report name")
    source = source.rstrip() + (
        "\n\nvalidation_loss = float(V27_METRICS[\"eval_loss\"])\n"
        "if not math.isfinite(validation_loss) or validation_loss >= TARGET_VALIDATION_LOSS:\n"
        "    raise RuntimeError(\n"
        "        f\"Training gate failed: best validation loss {validation_loss:.4f} "
        "must be below {TARGET_VALIDATION_LOSS:.2f}.\"\n"
        "    )\n"
        "print(f\"VALIDATION LOSS GATE PASSED: {validation_loss:.4f} < {TARGET_VALIDATION_LOSS:.2f}\")\n"
    )
    _set_cell_source(notebook, 13, source)

    _set_cell_source(
        notebook,
        14,
        "## Sau khi chạy notebook v27\n\n"
        f"V27 dùng bundle `{new_bundle}` (SHA-256 `{bundle_hash}`), khởi tạo từ adapter v11 nằm sẵn trong bundle; output mới nằm riêng tại `MyDrive/PCBUILD/runs/pcbuild-qwen3.5-2b-qlora-v27-open-parts-colab-intensive/`. Run yêu cầu best validation loss < 0,5; nếu không đạt, notebook báo lỗi và không đánh dấu hoàn tất. Notebook v26 và output cũ không bị thay đổi.\n\n"
        "Sau khi train, tải adapter v27 về và chạy `training/evaluate_extended.py` cho suite 56 lượt cùng fresh holdout 22 lượt. Không nạp adapter vào app nếu còn lỗi an toàn.\n",
    )

    if source_path.read_bytes() != original_bytes:
        raise RuntimeError("Source notebook changed during copy generation")
    for cell in notebook["cells"]:
        if cell.get("cell_type") == "code":
            cell["execution_count"] = None
            cell["outputs"] = []
    output_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = output_path.with_suffix(output_path.suffix + ".tmp")
    temporary.write_text(json.dumps(notebook, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    temporary.replace(output_path)
    return {
        "notebook": str(output_path),
        "bundle": str(bundle_path),
        "sha256": bundle_hash,
        "merged_examples": 2374,
        "new_external_examples": 2000,
        "source_notebook_unchanged": True,
        "bundle_manifest_files": len(manifest["files"]),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--bundle", type=Path, default=DEFAULT_BUNDLE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    print(json.dumps(generate_notebook(args.source, args.bundle, args.output), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
