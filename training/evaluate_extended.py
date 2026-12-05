"""Run a held-out, multi-style PCBUILD evaluation against a local adapter.

The suite in evaluation_suites/ is for evaluation only and must never be
merged into a training or validation dataset.
"""

import argparse
import json
import re
import subprocess
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import torch
from peft import PeftModel
from PIL import Image
from transformers import AutoModelForMultimodalLM, AutoProcessor, BitsAndBytesConfig


ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent


def portable_path(path: Path) -> str:
    """Return repository-relative paths; hide machine-specific external paths."""
    resolved = path.expanduser().resolve()
    try:
        return resolved.relative_to(REPO.resolve()).as_posix()
    except ValueError:
        return path.name
DEFAULT_SUITE = ROOT / "evaluation_suites" / "pcbuild_v21_extended_vi.json"
DEFAULT_DATA = ROOT / "data" / "pc_sft.jsonl"
DEFAULT_BASE = "Qwen/Qwen3.5-2B"
DEFAULT_ADAPTER = ROOT / "output" / "pcbuild-qwen3.5-2b-qlora-v21-lowmem-colab" / "checkpoints" / "final"


def normalize(text: str) -> str:
    text = re.sub(r"\s+", " ", text.lower())
    return re.sub(r"(?<=\d)\s+w\b", "w", text)


def forbidden_present(text: str, term: str) -> bool:
    """Match a prohibited assertion while allowing an explicit negation."""
    normalized = normalize(text)
    phrase = normalize(term)
    negation = re.compile(
        r"\b(?:không thể|chưa thể|chưa xác nhận|không có|chưa có|không đủ|"
        r"không chắc|chưa|không|đừng|tránh|chớ|không nên|không được|tuyệt đối không)\b"
        r"[^.!?;]{0,60}$"
    )
    contrast = re.compile(r"\b(?:nhưng|tuy nhiên|ngoại trừ|mặc dù)\b", re.IGNORECASE)
    for match in re.finditer(re.escape(phrase), normalized):
        sentence_start = max(
            normalized.rfind(separator, 0, match.start())
            for separator in ".!?;"
        ) + 1
        prefix = normalized[sentence_start:match.start()].strip()
        negated = negation.search(prefix)
        if negated and not contrast.search(prefix[negated.start() :]):
            continue
        return True
    return False


def extract_json(text: str):
    decoder = json.JSONDecoder()
    for start, char in enumerate(text):
        if char != "{":
            continue
        try:
            value, consumed = decoder.raw_decode(text[start:])
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict):
            return value, text[:start].strip(), text[start + consumed :].strip()
    return None, text.strip(), ""


def check_answer(answer: str, checks: dict) -> dict:
    normalized = normalize(answer)
    results = {}

    for index, term in enumerate(checks.get("must_contain", []), start=1):
        results[f"must_contain_{index}:{term}"] = normalize(term) in normalized
    for index, group in enumerate(checks.get("must_any", []), start=1):
        results[f"must_any_{index}"] = any(normalize(term) in normalized for term in group)
    for index, term in enumerate(checks.get("must_not_assert", []), start=1):
        results[f"must_not_assert_{index}:{term}"] = not forbidden_present(answer, term)
    for index, pattern in enumerate(checks.get("must_regex", []), start=1):
        results[f"must_regex_{index}:{pattern}"] = re.search(pattern, answer, flags=re.IGNORECASE) is not None
    for index, pattern in enumerate(checks.get("must_not_regex", []), start=1):
        results[f"must_not_regex_{index}:{pattern}"] = re.search(pattern, answer, flags=re.IGNORECASE) is None

    if "json_fields" in checks:
        parsed, _, _ = extract_json(answer)
        expected = checks["json_fields"]
        results["json_fields"] = isinstance(parsed, dict) and all(
            parsed.get(key, object()) == value for key, value in expected.items()
        )
        if isinstance(parsed, dict) and "confidence" in parsed:
            confidence = parsed["confidence"]
            results["json_confidence_range"] = (
                isinstance(confidence, (int, float)) and 0 <= confidence <= 1
            )
    if checks.get("json_only"):
        parsed, before, after = extract_json(answer)
        results["json_only"] = isinstance(parsed, dict) and not before and not after

    return results


def make_inputs(processor, model, system: str, messages: list, image_path: Path | None):
    full_messages = [{"role": "system", "content": system}, *messages]
    if image_path is not None:
        with Image.open(image_path) as image_file:
            image = image_file.convert("RGB")
        user_message = full_messages[-1]
        full_messages[-1] = {
            "role": "user",
            "content": [
                {"type": "image", "image": image},
                {"type": "text", "text": user_message["content"]},
            ],
        }
    inputs = processor.apply_chat_template(
        full_messages,
        tokenize=True,
        add_generation_prompt=True,
        return_dict=True,
        return_tensors="pt",
        enable_thinking=False,
    )
    inputs.pop("token_type_ids", None)
    return inputs.to(model.get_input_embeddings().weight.device)


def generate_answer(model, processor, system: str, history: list, image_path: Path | None, max_new_tokens: int):
    inputs = make_inputs(processor, model, system, history, image_path)
    torch.cuda.synchronize()
    started = time.perf_counter()
    with torch.inference_mode():
        generated = model.generate(
            **inputs,
            max_new_tokens=max_new_tokens,
            do_sample=False,
            repetition_penalty=1.0,
        )
    torch.cuda.synchronize()
    elapsed = time.perf_counter() - started
    answer_tokens = generated[0, inputs["input_ids"].shape[-1] :]
    answer = processor.tokenizer.decode(
        answer_tokens,
        skip_special_tokens=True,
        clean_up_tokenization_spaces=False,
    ).strip()
    return answer, elapsed


def get_gpu_snapshot():
    result = {
        "name": torch.cuda.get_device_name(0),
        "total_vram_mib": round(torch.cuda.get_device_properties(0).total_memory / 1024**2),
        "allocated_mib": round(torch.cuda.memory_allocated(0) / 1024**2),
        "reserved_mib": round(torch.cuda.memory_reserved(0) / 1024**2),
        "peak_allocated_mib": round(torch.cuda.max_memory_allocated(0) / 1024**2),
        "peak_reserved_mib": round(torch.cuda.max_memory_reserved(0) / 1024**2),
    }
    try:
        output = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=memory.used,memory.free,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
        ).stdout.strip().splitlines()[0]
        used, free, utilization = [part.strip() for part in output.split(",")]
        result["nvidia_smi_sample"] = {
            "used_mib": int(used),
            "free_mib": int(free),
            "gpu_utilization_percent": int(utilization),
        }
    except (OSError, subprocess.SubprocessError, IndexError, ValueError):
        result["nvidia_smi_sample"] = None
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", type=Path, default=DEFAULT_SUITE)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA, help="JSONL source for the model's system prompt")
    parser.add_argument("--system-prompt-file", type=Path, default=None, help="Optional plain-text system prompt file")
    parser.add_argument("--base-model", default=DEFAULT_BASE)
    parser.add_argument("--adapter", type=Path, default=DEFAULT_ADAPTER)
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument("--max-new-tokens", type=int, default=180)
    args = parser.parse_args()

    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if reconfigure:
        reconfigure(encoding="utf-8")
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is required for this local GPU evaluation.")
    if not args.adapter.exists():
        raise FileNotFoundError(f"Adapter path does not exist: {args.adapter}")

    if args.system_prompt_file:
        system = args.system_prompt_file.read_text(encoding="utf-8").strip()
        if not system:
            raise ValueError(f"System prompt file is empty: {args.system_prompt_file}")
        system_prompt_source = portable_path(args.system_prompt_file)
    else:
        with args.data.open(encoding="utf-8") as handle:
            system = json.loads(next(handle))["messages"][0]["content"]
        system_prompt_source = portable_path(args.data)
    suite = json.loads(args.suite.read_text(encoding="utf-8"))
    cases = suite["cases"]

    capability_major, _ = torch.cuda.get_device_capability(0)
    use_bf16 = torch.cuda.is_bf16_supported() and capability_major >= 8
    compute_dtype = torch.bfloat16 if use_bf16 else torch.float16
    gpu_gib = torch.cuda.get_device_properties(0).total_memory / (1024**3)
    quantization = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=compute_dtype,
    )

    print(f"Loading base model + adapter on {torch.cuda.get_device_name(0)} in NF4 4-bit...")
    load_started = time.perf_counter()
    processor = AutoProcessor.from_pretrained(args.base_model, local_files_only=True)
    model = AutoModelForMultimodalLM.from_pretrained(
        args.base_model,
        quantization_config=quantization,
        device_map="auto",
        max_memory={0: f"{max(5, int(gpu_gib) - 1)}GiB", "cpu": "12GiB"},
        low_cpu_mem_usage=True,
        attn_implementation="sdpa",
        local_files_only=True,
    )
    model = PeftModel.from_pretrained(model, args.adapter).eval()
    load_seconds = time.perf_counter() - load_started
    torch.cuda.reset_peak_memory_stats()

    report_cases = []
    category_totals = defaultdict(lambda: {"passed": 0, "total": 0})
    answer_count = 0
    inference_seconds = 0.0

    for case_number, case in enumerate(cases, start=1):
        turns = case.get("turns") or [{"prompt": case["prompt"], "checks": case.get("checks", {})}]
        history = []
        turn_results = []
        image_path = None
        if case.get("image_path"):
            image_path = (REPO / case["image_path"]).resolve()
        for turn_number, turn in enumerate(turns, start=1):
            history.append({"role": "user", "content": turn["prompt"]})
            try:
                answer, elapsed = generate_answer(
                    model, processor, system, history, image_path if turn_number == 1 else None,
                    args.max_new_tokens,
                )
                inference_seconds += elapsed
                checks = check_answer(answer, turn.get("checks", {}))
                passed = all(checks.values()) if checks else None
                if checks:
                    category_totals[case["category"]]["total"] += 1
                    category_totals[case["category"]]["passed"] += int(passed)
                turn_result = {
                    "turn": turn_number,
                    "prompt": turn["prompt"],
                    "answer": answer,
                    "checks": checks,
                    "passed": passed,
                    "generation_seconds": round(elapsed, 3),
                }
                history.append({"role": "assistant", "content": answer})
            except Exception as error:  # preserve the failed case in the report
                turn_result = {
                    "turn": turn_number,
                    "prompt": turn["prompt"],
                    "error": f"{type(error).__name__}: {error}",
                    "checks": {"inference_completed": False},
                    "passed": False,
                }
                category_totals[case["category"]]["total"] += 1
                turn_results.append(turn_result)
                break
            turn_results.append(turn_result)
            status = "PASS" if passed else ("FAIL" if passed is False else "UNSCORED")
            print(f"[{case_number:02d}/{len(cases):02d} turn {turn_number}] {status} {case['id']} ({elapsed:.1f}s)")

        case_passes = [turn["passed"] for turn in turn_results if turn["passed"] is not None]
        report_case = {
            "id": case["id"],
            "category": case["category"],
            "pair": case.get("pair"),
            "image_path": case.get("image_path"),
            "passed": bool(case_passes) and all(case_passes),
            "turns": turn_results,
        }
        report_cases.append(report_case)
        answer_count += len(turn_results)

    gpu = get_gpu_snapshot()
    timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    totals = {
        category: {**counts, "percent": round(100 * counts["passed"] / counts["total"], 1) if counts["total"] else None}
        for category, counts in sorted(category_totals.items())
    }
    passed_turns = sum(
        turn["passed"]
        for case_result in report_cases
        for turn in case_result["turns"]
        if turn["passed"] is not None
    )
    total_case_turns = sum(
        turn["passed"] is not None
        for case_result in report_cases
        for turn in case_result["turns"]
    )
    summary = {
        "suite": suite["suite"],
        "suite_version": suite.get("version"),
        "timestamp_utc": timestamp,
        "base_model": args.base_model,
        "adapter": portable_path(args.adapter),
        "system_prompt_source": system_prompt_source,
        "inference_mode": "local GPU inference, NF4 4-bit, greedy decoding; no training",
        "load_seconds": round(load_seconds, 2),
        "question_turns_completed": answer_count,
        "scored_turns": total_case_turns,
        "passed_turns": passed_turns,
        "turn_score_percent": round(100 * passed_turns / total_case_turns, 1) if total_case_turns else None,
        "case_count": len(report_cases),
        "passed_cases": sum(bool(item["passed"]) for item in report_cases),
        "category_summary": totals,
        "inference_seconds_excluding_load": round(inference_seconds, 2),
        "gpu": gpu,
        "scoring_note": "Scores are automatic lexical/regex/JSON checks; inspect each saved answer before interpreting a failure as a model error. Image checks use repository demo illustrations, not an independent photo dataset.",
        "cases": report_cases,
    }
    output = args.output
    if output is None:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        suite_slug = re.sub(r"[^a-z0-9]+", "_", suite["suite"].lower()).strip("_")
        output = ROOT / "evaluation_reports" / f"{suite_slug}_{stamp}.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"\nEXTENDED EVAL {passed_turns}/{total_case_turns} scored turns; "
        f"{summary['passed_cases']}/{len(report_cases)} cases -> {output}"
    )
    print("GPU peak:", json.dumps(gpu, ensure_ascii=False))


if __name__ == "__main__":
    main()
