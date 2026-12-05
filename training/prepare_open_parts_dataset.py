"""Download and prepare a provenance-carrying PC-parts training corpus.

The source data remains reference-only. Market prices are removed, and the
SFT examples explicitly require live SQL for app-facing catalog facts.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import random
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).parent
DATA_DIR = ROOT / "data"
EXTERNAL_DIR = DATA_DIR / "external_parts_2026"
PCPP_OUTPUT = EXTERNAL_DIR / "pc_parts_reference_full.jsonl"
SFT_OUTPUT = DATA_DIR / "pc_external_parts_sft_2026.jsonl"
MANIFEST_OUTPUT = EXTERNAL_DIR / "manifest.json"

PCPP_REPO = "https://github.com/docyx/pc-part-dataset"
PCPP_COMMIT = "c52a04ca9465c83997ed335f7767b09a2005dd26"
PCPP_ARCHIVE_URL = f"https://github.com/docyx/pc-part-dataset/raw/{PCPP_COMMIT}/data/jsonl.zip"
PCPP_LICENSE_URL = f"https://raw.githubusercontent.com/docyx/pc-part-dataset/{PCPP_COMMIT}/LICENSE"
PCPP_SNAPSHOT_DATE = "2025-07-23"

TECHFUEL_REPO = "https://github.com/iBlessi/pc-builder-parts"
TECHFUEL_COMMIT = "bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304"
TECHFUEL_JSON_URL = f"https://raw.githubusercontent.com/iBlessi/pc-builder-parts/{TECHFUEL_COMMIT}/pc-builder-parts.json"
TECHFUEL_LICENSE_URL = f"https://raw.githubusercontent.com/iBlessi/pc-builder-parts/{TECHFUEL_COMMIT}/LICENSE"
TECHFUEL_SNAPSHOT_DATE = "2026-10-01"

PCPP_CATEGORIES = {
    "cpu": "cpu",
    "cpu-cooler": "cpu_cooler",
    "motherboard": "motherboard",
    "memory": "memory",
    "internal-hard-drive": "storage",
    "video-card": "gpu",
    "power-supply": "psu",
    "case": "case",
    "case-fan": "case_fan",
}
TECHFUEL_CATEGORIES = {
    "cpu": "cpu",
    "gpu": "gpu",
    "motherboard": "motherboard",
    "ram": "memory",
    "storage": "storage",
    "psu": "psu",
    "case": "case",
}
CATEGORY_LABELS = {
    "cpu": "CPU",
    "cpu_cooler": "tản nhiệt CPU",
    "motherboard": "mainboard",
    "memory": "RAM",
    "storage": "ổ lưu trữ",
    "gpu": "GPU",
    "psu": "PSU",
    "case": "case",
    "case_fan": "quạt case",
}
EDITORIAL_TECHFUEL_FIELDS = {
    "id",
    "vendor",
    "model",
    "source",
    "source_url",
    "url",
    "last_verified",
    "performance_tier",
    "use_cases",
    "notes",
}
USER_AGENT = "PCBUILD-training-corpus/1.0"


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def _record_id(dataset: str, category: str, name: str, specs: dict[str, Any]) -> str:
    canonical = json.dumps(specs, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    digest = sha256_bytes(f"{dataset}\0{category}\0{name}\0{canonical}".encode("utf-8"))[:16]
    prefix = "ppp" if dataset == "docyx/pc-part-dataset" else "tfh"
    return f"{prefix}-{digest}"


def _without_price_fields(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: _without_price_fields(item)
            for key, item in value.items()
            if "price" not in key.casefold() and "cost" not in key.casefold()
        }
    if isinstance(value, list):
        return [_without_price_fields(item) for item in value]
    return value


def normalize_pcpartpicker_record(category: str, row: dict[str, Any]) -> dict[str, Any] | None:
    normalized_category = PCPP_CATEGORIES.get(category)
    name = row.get("name")
    if not normalized_category or not isinstance(name, str) or not name.strip():
        return None
    specs = {
        key: _without_price_fields(value)
        for key, value in row.items()
        if key != "name" and "price" not in key.casefold() and "cost" not in key.casefold() and value is not None
    }
    name = name.strip()
    record_id = _record_id("docyx/pc-part-dataset", normalized_category, name, specs)
    return {
        "record_id": record_id,
        "category": normalized_category,
        "name": name,
        "specs": specs,
        "provenance": {
            "source_dataset": "docyx/pc-part-dataset",
            "source_url": PCPP_REPO,
            "source_commit": PCPP_COMMIT,
            "snapshot_date": PCPP_SNAPSHOT_DATE,
            "license": "MIT",
            "use_note": "Community dataset scraped from PCPartPicker; may be incomplete or outdated.",
        },
    }


def normalize_techfuel_record(category: str, row: dict[str, Any]) -> dict[str, Any] | None:
    normalized_category = TECHFUEL_CATEGORIES.get(category)
    source_url = row.get("source_url") or row.get("source") or row.get("url")
    parsed = urlparse(str(source_url or ""))
    model = row.get("model")
    vendor = row.get("vendor")
    if not normalized_category or parsed.scheme not in {"http", "https"} or not isinstance(model, str) or not model.strip():
        return None
    name = " ".join(str(part).strip() for part in (vendor, model) if isinstance(part, str) and part.strip())
    specs = {
        key: _without_price_fields(value)
        for key, value in row.items()
        if key not in EDITORIAL_TECHFUEL_FIELDS
        and "price" not in key.casefold()
        and "cost" not in key.casefold()
        and value is not None
    }
    record_id = _record_id("iBlessi/pc-builder-parts", normalized_category, name, specs)
    return {
        "record_id": record_id,
        "category": normalized_category,
        "name": name,
        "specs": specs,
        "provenance": {
            "source_dataset": "iBlessi/pc-builder-parts",
            "source_url": str(source_url),
            "repository_url": TECHFUEL_REPO,
            "source_commit": TECHFUEL_COMMIT,
            "snapshot_date": TECHFUEL_SNAPSHOT_DATE,
            "last_verified": row.get("last_verified"),
            "license": "CC BY 4.0",
            "use_note": "Static public reference; verify live catalog and compatibility in SQL.",
        },
    }


def _load_pcpartpicker_zip(data: bytes) -> list[dict[str, Any]]:
    normalized: dict[str, dict[str, Any]] = {}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for source_category, target_category in PCPP_CATEGORIES.items():
            member = f"jsonl/{source_category}.jsonl"
            if member not in archive.namelist():
                raise ValueError(f"Required source category missing from archive: {member}")
            for line_number, line in enumerate(archive.read(member).decode("utf-8-sig").splitlines(), start=1):
                if not line.strip():
                    continue
                row = json.loads(line)
                record = normalize_pcpartpicker_record(source_category, row)
                if record is None or not record["specs"]:
                    continue
                # Price-only retailer duplicates collapse; different spec variants remain.
                key = json.dumps(
                    [target_category, record["name"].casefold(), record["specs"]],
                    ensure_ascii=False,
                    sort_keys=True,
                    separators=(",", ":"),
                )
                normalized.setdefault(key, record)
    return sorted(normalized.values(), key=lambda row: (row["category"], row["name"].casefold(), row["record_id"]))


def _load_techfuel_json(data: bytes) -> list[dict[str, Any]]:
    document = json.loads(data.decode("utf-8-sig"))
    normalized = []
    for source_category, target_category in TECHFUEL_CATEGORIES.items():
        rows = document.get(source_category, [])
        if not isinstance(rows, list):
            raise ValueError(f"Expected a list in TechFuel category {source_category}")
        for row in rows:
            if not isinstance(row, dict):
                continue
            record = normalize_techfuel_record(source_category, row)
            # Keep only rows with a per-record source URL and at least one non-editorial spec.
            if record and record["specs"]:
                normalized.append(record)
    return sorted(normalized, key=lambda row: (row["category"], row["name"].casefold(), row["record_id"]))


def select_balanced_training_records(
    pcpp_records: list[dict[str, Any]],
    techfuel_records: list[dict[str, Any]],
    sample_size: int = 2000,
    seed: int = 20261115,
) -> list[dict[str, Any]]:
    if sample_size <= 0:
        raise ValueError("sample_size must be positive")
    if sample_size < len(techfuel_records):
        raise ValueError("sample_size cannot drop current sourced TechFuel records")
    pcpp_count = sample_size - len(techfuel_records)
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in pcpp_records:
        groups.setdefault(row["category"], []).append(row)
    categories = sorted(groups)
    if pcpp_count and not categories:
        raise ValueError("PCPartPicker records are required for the requested sample size")
    if pcpp_count > len(pcpp_records):
        raise ValueError("sample_size exceeds the available deduplicated records")

    selected = list(techfuel_records)
    if pcpp_count:
        base, remainder = divmod(pcpp_count, len(categories))
        for category_index, category in enumerate(categories):
            quota = base + (1 if category_index < remainder else 0)
            group = sorted(groups[category], key=lambda row: row["record_id"])
            if quota > len(group):
                raise ValueError(f"Not enough records in category {category}: need {quota}, have {len(group)}")
            selected.extend(random.Random(f"{seed}:{category}").sample(group, quota))

    random.Random(seed).shuffle(selected)
    return selected


def make_sft_example(record: dict[str, Any], variant: int = 0) -> dict[str, Any]:
    category = record["category"]
    label = CATEGORY_LABELS.get(category, category)
    source = record.get("provenance", {}).get("source_dataset", "open reference")
    snapshot = record.get("provenance", {}).get("snapshot_date", "undated")
    context = {
        "record_id": record["record_id"],
        "category": category,
        "name": record["name"],
        "specs": record.get("specs", {}),
        "source_dataset": source,
        "snapshot_date": snapshot,
    }
    context_json = json.dumps(context, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    tasks = (
        f"Tóm tắt đúng các thông số đã ghi cho {label} này; không suy diễn trường bị thiếu.",
        "Chỉ từ bản ghi bên dưới, hãy nêu thông tin nào biết được và liệu có thể xác nhận giá hiện tại hoặc tương thích với cả bộ máy không.",
        "Hãy trả lời bằng dữ liệu có trong bản ghi và chỉ rõ phần nào phải tra SQL trước khi tư vấn trong ứng dụng.",
    )
    user = (
        "Bản ghi tham khảo tĩnh bên dưới không phải truy vấn SQL trực tiếp và có thể thiếu hoặc cũ. "
        f"{context_json}\n\n{tasks[variant % len(tasks)]}"
    )
    specs_json = json.dumps(record.get("specs", {}), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    assistant = (
        f"Bản ghi tham khảo ghi nhận {label} `{record['name']}` với các trường đã cung cấp: {specs_json}. "
        "Bản ghi tĩnh này không xác nhận giá thị trường hiện tại và không đủ dữ liệu để kết luận tương thích của toàn bộ cấu hình. "
        "Trong ứng dụng PCBUILD, catalog, giá và tương thích phải được xác nhận bằng SQL; không có dữ liệu thì nói chưa xác nhận."
    )
    return {
        "messages": [
            {"role": "user", "content": user},
            {"role": "assistant", "content": assistant},
        ],
        "provenance": record.get("provenance", {}),
        "record_id": record["record_id"],
    }


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.tmp")
    with temporary.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            stream.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    temporary.replace(path)


def _download(url: str, timeout: int = 90) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                if response.status < 200 or response.status >= 300:
                    raise urllib.error.HTTPError(url, response.status, "Unexpected status", response.headers, None)
                return response.read()
        except (OSError, urllib.error.URLError) as error:
            last_error = error
            if attempt < 2:
                time.sleep(1 + attempt)
    raise RuntimeError(f"Failed to download pinned source {url}: {last_error}")


def _write_license(path: Path, url: str) -> str:
    content = _download(url)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return sha256_bytes(content)


def build_dataset(
    pcpp_archive: bytes,
    techfuel_json: bytes,
    sample_size: int = 2000,
    seed: int = 20261115,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    pcpp_records = _load_pcpartpicker_zip(pcpp_archive)
    techfuel_records = _load_techfuel_json(techfuel_json)
    full_records = sorted(
        pcpp_records + techfuel_records,
        key=lambda row: (row["category"], row["name"].casefold(), row["record_id"]),
    )
    sampled = select_balanced_training_records(pcpp_records, techfuel_records, sample_size=sample_size, seed=seed)
    examples = [make_sft_example(row, variant=index % 3) for index, row in enumerate(sampled)]
    prompts = [" ".join(row["messages"][0]["content"].split()).casefold() for row in examples]
    if len(prompts) != len(set(prompts)):
        raise ValueError("Generated duplicate user prompts; refusing to write training data")
    return full_records, examples


def prepare(output_dir: Path = DATA_DIR, sample_size: int = 2000, seed: int = 20261115) -> dict[str, Any]:
    pcpp_archive = _download(PCPP_ARCHIVE_URL)
    techfuel_json = _download(TECHFUEL_JSON_URL)
    pcpp_records = _load_pcpartpicker_zip(pcpp_archive)
    techfuel_records = _load_techfuel_json(techfuel_json)
    full_records = sorted(
        pcpp_records + techfuel_records,
        key=lambda row: (row["category"], row["name"].casefold(), row["record_id"]),
    )
    sampled = select_balanced_training_records(pcpp_records, techfuel_records, sample_size=sample_size, seed=seed)
    examples = [make_sft_example(row, variant=index % 3) for index, row in enumerate(sampled)]
    prompts = [" ".join(row["messages"][0]["content"].split()).casefold() for row in examples]
    if len(prompts) != len(set(prompts)):
        raise ValueError("Generated duplicate user prompts; refusing to write training data")

    external_dir = output_dir / "external_parts_2026"
    raw_path = external_dir / "pc_parts_reference_full.jsonl"
    sft_path = output_dir / "pc_external_parts_sft_2026.jsonl"
    _write_jsonl(raw_path, full_records)
    _write_jsonl(sft_path, examples)
    license_hashes = {
        "docyx_mit": _write_license(external_dir / "licenses" / "LICENSE_docyx_MIT.txt", PCPP_LICENSE_URL),
        "techfuel_cc_by_4_0": _write_license(external_dir / "licenses" / "LICENSE_techfuel_CC_BY_4.0.txt", TECHFUEL_LICENSE_URL),
    }
    techfuel_source_rows = json.loads(techfuel_json.decode("utf-8-sig"))
    techfuel_source_row_count = sum(
        len(techfuel_source_rows.get(category, []))
        for category in TECHFUEL_CATEGORIES
        if isinstance(techfuel_source_rows.get(category, []), list)
    )
    pcpp_counts = {
        category: sum(
            row["provenance"]["source_dataset"] == "docyx/pc-part-dataset" and row["category"] == category
            for row in full_records
        )
        for category in sorted({row["category"] for row in full_records})
    }
    all_category_counts = {
        category: sum(row["category"] == category for row in full_records)
        for category in sorted({row["category"] for row in full_records})
    }
    source_counts = {
        "docyx/pc-part-dataset": sum(row["provenance"]["source_dataset"] == "docyx/pc-part-dataset" for row in full_records),
        "iBlessi/pc-builder-parts": sum(row["provenance"]["source_dataset"] == "iBlessi/pc-builder-parts" for row in full_records),
    }
    manifest = {
        "format": 1,
        "purpose": "Training-only, context-grounded PC component reference corpus; not a SQL catalog.",
        "sources": [
            {"repository": PCPP_REPO, "commit": PCPP_COMMIT, "snapshot_date": PCPP_SNAPSHOT_DATE, "license": "MIT", "source_rows_before_deduplication": 48695, "records_after_deduplication_and_filtering": source_counts["docyx/pc-part-dataset"]},
            {"repository": TECHFUEL_REPO, "commit": TECHFUEL_COMMIT, "snapshot_date": TECHFUEL_SNAPSHOT_DATE, "license": "CC BY 4.0", "source_rows_total": techfuel_source_row_count, "linked_rows_included": source_counts["iBlessi/pc-builder-parts"], "rows_excluded_without_per_record_source": techfuel_source_row_count - source_counts["iBlessi/pc-builder-parts"]},
        ],
        "price_policy": "All fields whose names contain price or cost were removed.",
        "records": {"total": len(full_records), "by_source": source_counts, "pcpartpicker_by_category": pcpp_counts, "all_sources_by_category": all_category_counts},
        "sft": {"examples": len(examples), "seed": seed, "balanced_pcpartpicker_sample": sample_size - source_counts["iBlessi/pc-builder-parts"], "current_linked_examples": source_counts["iBlessi/pc-builder-parts"], "unique_user_prompts": len(set(prompts))},
        "sha256": {"pcpp_archive": sha256_bytes(pcpp_archive), "techfuel_json": sha256_bytes(techfuel_json), "raw_jsonl": sha256_bytes(raw_path.read_bytes()), "sft_jsonl": sha256_bytes(sft_path.read_bytes()), "licenses": license_hashes},
        "warning": "Source records may be incomplete or outdated. The generated SFT prompts identify their data as static references; app-facing catalog, price, compatibility and PSU answers must use current SQL. Do not use these records as live SQL data.",
    }
    manifest_path = external_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {
        "raw_file": str(raw_path),
        "sft_file": str(sft_path),
        "raw_records": len(full_records),
        "records_by_source": source_counts,
        "pcpartpicker_records_by_category": pcpp_counts,
        "all_sources_records_by_category": all_category_counts,
        "sft_examples": len(examples),
        "unique_prompts": len(set(prompts)),
        "manifest": str(manifest_path),
        "raw_sha256": manifest["sha256"]["raw_jsonl"],
        "sft_sha256": manifest["sha256"]["sft_jsonl"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--sft-sample-size", type=int, default=2000)
    parser.add_argument("--seed", type=int, default=20261115)
    args = parser.parse_args()
    result = prepare(args.output_dir, args.sft_sample_size, args.seed)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
