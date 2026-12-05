"""Build a versioned v27 Colab bundle with the external parts supplement."""

from __future__ import annotations

import argparse
import hashlib
import json
import tempfile
import zipfile
from pathlib import Path
from typing import Any

import make_colab_bundle as base

ROOT = Path(__file__).parent
REPO_ROOT = ROOT.parent
DEFAULT_OUTPUT = ROOT / "colab-bundles" / "pcbuild-colab-bundle-v27-open-parts.zip"
EXTRA_FILES = (
    ROOT / "prepare_open_parts_dataset.py",
    ROOT / "data" / "pc_external_parts_sft_2026.jsonl",
    ROOT / "data" / "external_parts_2026" / "pc_parts_reference_full.jsonl",
    ROOT / "data" / "external_parts_2026" / "manifest.json",
    ROOT / "data" / "external_parts_2026" / "licenses" / "LICENSE_docyx_MIT.txt",
    ROOT / "data" / "external_parts_2026" / "licenses" / "LICENSE_techfuel_CC_BY_4.0.txt",
)


def collect_v27_files() -> list[Path]:
    files = {path.resolve() for path in base.collect_files()}
    missing = [path for path in EXTRA_FILES if not path.is_file()]
    if missing:
        raise FileNotFoundError(f"Required open-parts bundle inputs are missing: {missing}")
    files.update(path.resolve() for path in EXTRA_FILES)
    dataset_card = ROOT / "open_parts_dataset.md"
    if not dataset_card.is_file():
        raise FileNotFoundError(f"Dataset card is missing: {dataset_card}")
    files.add(dataset_card.resolve())
    return sorted(files, key=lambda path: path.relative_to(REPO_ROOT).as_posix())


def create_manifest(members: list[Path]) -> dict[str, Any]:
    training_data = [f"training/data/{name}" for name in base.COLAB_DATA_FILES]
    training_data.append("training/data/pc_external_parts_sft_2026.jsonl")
    reference_data = [
        "training/data/external_parts_2026/pc_parts_reference_full.jsonl",
        "training/data/external_parts_2026/manifest.json",
        "training/data/external_parts_2026/licenses/LICENSE_docyx_MIT.txt",
        "training/data/external_parts_2026/licenses/LICENSE_techfuel_CC_BY_4.0.txt",
    ]
    return {
        "format": 2,
        "purpose": "PCBUILD Colab QLoRA bundle with open PC-parts training supplement",
        "included_seed_adapter": "training/output/pcbuild-qwen3.5-2b-qlora-v11",
        "included_training_data": training_data,
        "included_reference_data": reference_data,
        "files": {
            path.relative_to(REPO_ROOT).as_posix(): base.digest(path)
            for path in members
        },
    }


def build_bundle(output: Path = DEFAULT_OUTPUT) -> dict[str, Any]:
    members = collect_v27_files()
    manifest = create_manifest(members)
    output = output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(output.suffix + ".tmp")
    try:
        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
            for path in members:
                archive.write(path, path.relative_to(REPO_ROOT).as_posix())
            archive.writestr("COLAB_BUNDLE_MANIFEST.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        temporary.replace(output)
    finally:
        if temporary.exists():
            temporary.unlink()
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    return {
        "bundle": str(output),
        "files": len(members),
        "training_data": manifest["included_training_data"],
        "reference_data": manifest["included_reference_data"],
        "size_mib": round(output.stat().st_size / (1024 * 1024), 1),
        "sha256": digest,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    print(json.dumps(build_bundle(args.output), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
