"""QLoRA fine-tuning of the stronger Qwen3.5-2B multimodal model."""

import argparse
import gc
import hashlib
import json
import os
import random
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path

import torch
from peft import LoraConfig, PeftModel, get_peft_model, prepare_model_for_kbit_training
from torch.nn.utils.rnn import pad_sequence
from transformers import (
    AutoModelForMultimodalLM,
    AutoProcessor,
    BitsAndBytesConfig,
    EarlyStoppingCallback,
    Trainer,
    TrainerCallback,
    TrainingArguments,
)
from transformers.trainer_utils import get_last_checkpoint


ROOT = Path(__file__).parent
DATA = ROOT / "data" / "pc_sft.jsonl"
MODEL_ID = "Qwen/Qwen3.5-2B"
OUTPUT = ROOT / "output" / "pcbuild-qwen3.5-2b-qlora-v3"
MAX_LENGTH = 768


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json_atomic(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


class ColabPersistenceCallback(TrainerCallback):
    """Mirror checkpoints and progress to Drive without an external tracker."""

    def __init__(self, output_dir: Path, backup_dir: Path, keep_checkpoints: int = 2):
        self.output_dir = output_dir
        self.backup_dir = backup_dir
        self.keep_checkpoints = keep_checkpoints
        self.backup_dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def _replace_directory(source: Path, destination: Path) -> None:
        staging = destination.with_name(f".{destination.name}.uploading-{os.getpid()}")
        if staging.exists():
            shutil.rmtree(staging)
        shutil.copytree(source, staging)

        previous = destination.with_name(f".{destination.name}.previous-{os.getpid()}")
        if previous.exists():
            shutil.rmtree(previous)
        if destination.exists():
            destination.replace(previous)
        try:
            staging.replace(destination)
        except Exception:
            if previous.exists() and not destination.exists():
                previous.replace(destination)
            raise
        if previous.exists():
            shutil.rmtree(previous)

    def on_log(self, args, state, control, logs=None, **kwargs):
        if not state.is_world_process_zero or not logs:
            return control
        entry = {
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "step": state.global_step,
            "epoch": state.epoch,
            **{key: value for key, value in logs.items() if isinstance(value, (str, int, float, bool))},
        }
        line = json.dumps(entry, ensure_ascii=False)
        progress = self.backup_dir / "progress.jsonl"
        with progress.open("a", encoding="utf-8", newline="\n") as stream:
            stream.write(line + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        write_json_atomic(self.backup_dir / "heartbeat.json", entry)
        return control

    def on_save(self, args, state, control, **kwargs):
        if not state.is_world_process_zero:
            return control
        checkpoint = self.output_dir / f"checkpoint-{state.global_step}"
        if not checkpoint.is_dir():
            raise FileNotFoundError(f"Trainer checkpoint is missing: {checkpoint}")
        destination = self.backup_dir / checkpoint.name
        self._replace_directory(checkpoint, destination)
        write_json_atomic(
            self.backup_dir / "latest_checkpoint.json",
            {
                "checkpoint": checkpoint.name,
                "global_step": state.global_step,
                "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            },
        )

        checkpoints = sorted(
            self.backup_dir.glob("checkpoint-*"),
            key=lambda path: int(path.name.rsplit("-", 1)[-1]),
        )
        for old_checkpoint in checkpoints[:-self.keep_checkpoints]:
            shutil.rmtree(old_checkpoint)
        return control

    def sync_final_artifacts(self, metrics: dict) -> None:
        staging = self.backup_dir / f".final.uploading-{os.getpid()}"
        if staging.exists():
            shutil.rmtree(staging)
        staging.mkdir(parents=True)
        for artifact in self.output_dir.iterdir():
            if artifact.is_file():
                shutil.copy2(artifact, staging / artifact.name)
        write_json_atomic(staging / "training_metrics.json", metrics)
        write_json_atomic(
            staging / "artifact_manifest.json",
            {
                "timestamp_utc": datetime.now(timezone.utc).isoformat(),
                "files": {
                    artifact.name: sha256_file(artifact)
                    for artifact in staging.iterdir()
                    if artifact.is_file()
                },
            },
        )
        final = self.backup_dir / "final"
        previous = self.backup_dir / f".final.previous-{os.getpid()}"
        if previous.exists():
            shutil.rmtree(previous)
        if final.exists():
            final.replace(previous)
        try:
            staging.replace(final)
        except Exception:
            if previous.exists() and not final.exists():
                previous.replace(final)
            raise
        if previous.exists():
            shutil.rmtree(previous)


def read_data(path: Path):
    rows = []
    with path.open(encoding="utf-8") as f:
        for line in f:
            if line.strip():
                rows.append(json.loads(line)["messages"])
    if len(rows) < 40:
        raise ValueError(f"Expected at least 40 training examples, found {len(rows)}")
    return rows


def encode_rows(processor, conversations):
    encoded = []
    for messages in conversations:
        prefix = processor.apply_chat_template(
            messages[:-1], tokenize=True, add_generation_prompt=True,
            return_dict=True, return_tensors="pt", enable_thinking=False
        )
        full = processor.apply_chat_template(
            messages, tokenize=True, add_generation_prompt=False,
            return_dict=True, return_tensors="pt", enable_thinking=False
        )
        ids = full["input_ids"].squeeze(0)[:MAX_LENGTH]
        mask = full.get("attention_mask", torch.ones_like(full["input_ids"])).squeeze(0)[:MAX_LENGTH]
        labels = ids.clone()
        labels[:min(prefix["input_ids"].shape[-1], labels.shape[-1])] = -100
        if not (labels != -100).any():
            continue
        row = {"input_ids": ids, "attention_mask": mask, "labels": labels}
        for key, value in full.items():
            if key not in row and isinstance(value, torch.Tensor) and value.ndim >= 2 and value.shape[-1] == full["input_ids"].shape[-1]:
                row[key] = value.squeeze(0)[:MAX_LENGTH]
        encoded.append(row)
    if len(encoded) < 40:
        raise ValueError(f"Only {len(encoded)} examples have assistant tokens after encoding")
    return encoded


class PcCollator:
    def __init__(self, pad_id: int):
        self.pad_id = pad_id

    def __call__(self, features):
        batch = {
            "input_ids": pad_sequence([x["input_ids"] for x in features], batch_first=True, padding_value=self.pad_id),
            "attention_mask": pad_sequence([x["attention_mask"] for x in features], batch_first=True, padding_value=0),
            "labels": pad_sequence([x["labels"] for x in features], batch_first=True, padding_value=-100),
        }
        for key in features[0]:
            if key not in batch:
                batch[key] = pad_sequence([x[key] for x in features], batch_first=True, padding_value=0)
        return batch


def set_gradient_checkpointing(model, enabled: bool) -> None:
    if enabled:
        model.gradient_checkpointing_enable(
            gradient_checkpointing_kwargs={"use_reentrant": False}
        )
        if hasattr(model, "enable_input_require_grads"):
            model.enable_input_require_grads()
    elif hasattr(model, "gradient_checkpointing_disable"):
        model.gradient_checkpointing_disable()
        if hasattr(model, "disable_input_require_grads"):
            model.disable_input_require_grads()


def benchmark_micro_batch_sizes(
    model,
    train_set,
    collator,
    effective_batch_size: int,
    max_micro_batch_size: int,
    gpu_memory_utilization: float,
    compute_dtype: torch.dtype,
) -> tuple[int, bool, dict]:
    """Measure forward/backward token throughput and choose a safe micro-batch.

    The benchmark uses the longest encoded examples, performs no optimizer
    updates, and keeps a memory reserve for the real optimizer/trainer loop.
    """
    candidate_sizes = [
        size
        for size in (1, 2, 4, 8, 16)
        if size <= min(effective_batch_size, max_micro_batch_size)
        and effective_batch_size % size == 0
    ]
    candidate_sizes.sort(reverse=True)
    if not candidate_sizes:
        raise ValueError("No benchmark batch size divides the effective batch size")

    device = model.get_input_embeddings().weight.device
    if device.type != "cuda":
        raise RuntimeError(f"Model input embeddings are on {device}, expected Google CUDA GPU")
    device_index = device.index or 0
    total_bytes = torch.cuda.get_device_properties(device_index).total_memory
    free_bytes, _ = torch.cuda.mem_get_info(device_index)
    allocated_before = torch.cuda.memory_allocated(device_index)
    accessible_bytes = allocated_before + free_bytes
    memory_limit_bytes = min(
        int(total_bytes * gpu_memory_utilization),
        int(accessible_bytes * gpu_memory_utilization),
    )
    memory_limit_gib = memory_limit_bytes / (1024**3)
    longest = sorted(train_set, key=lambda row: row["input_ids"].numel(), reverse=True)
    benchmark_rows = []

    def measure(size: int, use_checkpointing: bool) -> dict:
        batch = None
        loss = None
        try:
            batch = collator(longest[:size])
            batch = {
                key: value.to(device, non_blocking=True) if isinstance(value, torch.Tensor) else value
                for key, value in batch.items()
            }
            tokens_per_step = int(batch["attention_mask"].sum().item())
            elapsed_steps = []
            torch.cuda.empty_cache()
            torch.cuda.reset_peak_memory_stats(device_index)
            model.train()
            for step in range(3):
                model.zero_grad(set_to_none=True)
                torch.cuda.synchronize(device_index)
                started = time.perf_counter()
                with torch.autocast(device_type="cuda", dtype=compute_dtype):
                    loss = model(**batch).loss
                loss.backward()
                torch.cuda.synchronize(device_index)
                duration = time.perf_counter() - started
                if step > 0:  # discard first-step warmup
                    elapsed_steps.append(duration)
                model.zero_grad(set_to_none=True)
                del loss
                loss = None

            peak_allocated = torch.cuda.max_memory_allocated(device_index)
            peak_reserved = torch.cuda.max_memory_reserved(device_index)
            measured_tokens = tokens_per_step * len(elapsed_steps)
            elapsed = sum(elapsed_steps)
            tokens_per_second = measured_tokens / elapsed if elapsed else 0.0
            result = {
                "micro_batch_size": size,
                "gradient_checkpointing": use_checkpointing,
                "tokens_per_second": round(tokens_per_second, 2),
                "peak_allocated_gib": round(peak_allocated / (1024**3), 3),
                "peak_reserved_gib": round(peak_reserved / (1024**3), 3),
                "within_memory_budget": (
                    peak_allocated <= memory_limit_bytes
                    and peak_reserved <= memory_limit_bytes
                ),
                "error": None,
            }
            print("Batch probe:", json.dumps(result, ensure_ascii=False))
            return result
        except RuntimeError as error:
            if not isinstance(error, torch.cuda.OutOfMemoryError) and "out of memory" not in str(error).lower():
                raise
            result = {
                "micro_batch_size": size,
                "gradient_checkpointing": use_checkpointing,
                "tokens_per_second": 0.0,
                "peak_allocated_gib": round(torch.cuda.max_memory_allocated(device_index) / (1024**3), 3),
                "peak_reserved_gib": round(torch.cuda.max_memory_reserved(device_index) / (1024**3), 3),
                "within_memory_budget": False,
                "error": "CUDA OOM",
            }
            print("Batch probe:", json.dumps(result, ensure_ascii=False))
            return result
        finally:
            model.zero_grad(set_to_none=True)
            if loss is not None:
                del loss
            if batch is not None:
                del batch
            gc.collect()
            torch.cuda.empty_cache()
            try:
                torch.cuda.synchronize(device_index)
            except RuntimeError:
                pass

    # First benchmark the fastest low-memory option: no activation recompute.
    set_gradient_checkpointing(model, False)
    no_checkpointing = [measure(size, False) for size in candidate_sizes]
    benchmark_rows.extend(no_checkpointing)
    viable_no_checkpointing = [
        result for result in no_checkpointing if result["within_memory_budget"]
    ]
    best_no_checkpointing = (
        max(viable_no_checkpointing, key=lambda result: result["tokens_per_second"])
        if viable_no_checkpointing
        else None
    )

    # Only pay the checkpointing cost to test larger batches than the fastest
    # safe non-checkpointed batch, or to recover from OOM at every batch size.
    larger_candidates = [
        size for size in candidate_sizes
        if best_no_checkpointing is None or size > best_no_checkpointing["micro_batch_size"]
    ]
    if larger_candidates:
        set_gradient_checkpointing(model, True)
        checkpointed = [measure(size, True) for size in larger_candidates]
        benchmark_rows.extend(checkpointed)

    viable = [result for result in benchmark_rows if result["within_memory_budget"]]
    if not viable:
        raise RuntimeError(
            "No micro-batch fit the GPU safety budget, even with gradient checkpointing. "
            f"Try a fresh Google GPU runtime or reduce MAX_LENGTH; memory limit={memory_limit_gib:.2f} GiB."
        )
    selected = max(viable, key=lambda result: result["tokens_per_second"])
    set_gradient_checkpointing(model, selected["gradient_checkpointing"])
    model.train()
    report = {
        "gpu_name": torch.cuda.get_device_name(device_index),
        "gpu_total_gib": round(total_bytes / (1024**3), 2),
        "free_memory_before_benchmark_gib": round(free_bytes / (1024**3), 2),
        "memory_limit_gib": round(memory_limit_gib, 2),
        "effective_batch_size": effective_batch_size,
        "selected_micro_batch_size": selected["micro_batch_size"],
        "selected_gradient_checkpointing": selected["gradient_checkpointing"],
        "selected_tokens_per_second": selected["tokens_per_second"],
        "candidates": benchmark_rows,
    }
    print("Micro-batch benchmark:", json.dumps(report, ensure_ascii=False))
    return selected["micro_batch_size"], selected["gradient_checkpointing"], report


def choose_language_lora_targets(model):
    targets = set()
    for name, module in model.named_modules():
        lowered = name.lower()
        if any(part in lowered for part in ("visual", "vision", "merger", "projector")):
            continue
        if isinstance(module, torch.nn.Linear):
            targets.add(name.rsplit(".", 1)[-1])
    targets.discard("lm_head")
    if not targets:
        raise RuntimeError("Could not find language linear layers for LoRA")
    return sorted(targets)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=float, default=3)
    parser.add_argument("--learning-rate", type=float, default=2e-5)
    parser.add_argument("--model", default=MODEL_ID)
    parser.add_argument("--data", type=Path, default=DATA)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--init-adapter", type=Path, default=None)
    parser.add_argument("--resume-from-checkpoint", default=None, help="Checkpoint path or 'auto' under --output")
    parser.add_argument("--checkpoint-backup-dir", type=Path, default=None, help="Persistent Drive directory for checkpoints/logs")
    parser.add_argument("--save-steps", type=int, default=8)
    parser.add_argument("--eval-steps", type=int, default=8)
    parser.add_argument("--logging-steps", type=int, default=1)
    parser.add_argument("--report-to", choices=("none", "tensorboard"), default="none")
    parser.add_argument("--early-stopping-patience", type=int, default=0, help="Stop after this many evals without validation loss improvement; 0 disables it")
    parser.add_argument("--micro-batch-size", type=int, default=1, help="Per-device batch size; raise to improve GPU throughput when memory allows")
    parser.add_argument("--effective-batch-size", type=int, default=4, help="Train examples per optimizer update, excluding distributed workers")
    parser.add_argument("--auto-micro-batch", action="store_true", help="Benchmark safe batch sizes on the assigned Google GPU and select the fastest")
    parser.add_argument("--max-micro-batch-size", type=int, default=8)
    parser.add_argument("--gpu-memory-utilization", type=float, default=0.86, help="Peak allocated VRAM safety ceiling during the batch benchmark")
    parser.add_argument("--gradient-checkpointing", choices=("on", "off"), default="on")
    parser.add_argument("--dataloader-num-workers", type=int, default=0)
    parser.add_argument("--train-sampling-strategy", choices=("random", "sequential", "group_by_length"), default="random")
    args = parser.parse_args()

    if not torch.cuda.is_available():
        raise RuntimeError("A CUDA GPU is required")
    if args.save_steps < 1 or args.eval_steps < 1 or args.logging_steps < 1:
        raise ValueError("save/eval/logging steps must all be positive")
    if args.save_steps != args.eval_steps:
        raise ValueError("--save-steps and --eval-steps must match when selecting the best checkpoint")
    if args.epochs <= 0:
        raise ValueError("--epochs must be positive")
    if args.early_stopping_patience < 0:
        raise ValueError("--early-stopping-patience cannot be negative")
    if args.micro_batch_size < 1 or args.effective_batch_size < 1:
        raise ValueError("--micro-batch-size and --effective-batch-size must be positive")
    if args.max_micro_batch_size < 1:
        raise ValueError("--max-micro-batch-size must be positive")
    if not 0.5 <= args.gpu_memory_utilization <= 0.95:
        raise ValueError("--gpu-memory-utilization must be between 0.5 and 0.95")
    if args.dataloader_num_workers < 0:
        raise ValueError("--dataloader-num-workers cannot be negative")
    if not args.auto_micro_batch and args.effective_batch_size % args.micro_batch_size:
        raise ValueError("--effective-batch-size must be divisible by --micro-batch-size")
    args.output.mkdir(parents=True, exist_ok=True)
    resume_from_checkpoint = args.resume_from_checkpoint
    if resume_from_checkpoint == "auto":
        resume_from_checkpoint = get_last_checkpoint(str(args.output))
    if resume_from_checkpoint and not Path(resume_from_checkpoint).is_dir():
        raise FileNotFoundError(f"Resume checkpoint not found: {resume_from_checkpoint}")
    random.seed(42)
    torch.manual_seed(42)
    torch.cuda.manual_seed_all(42)

    conversations = read_data(args.data)
    processor = AutoProcessor.from_pretrained(args.model)
    processor.tokenizer.padding_side = "right"
    if processor.tokenizer.pad_token_id is None:
        processor.tokenizer.pad_token = processor.tokenizer.eos_token
    encoded = encode_rows(processor, conversations)
    random.shuffle(encoded)
    eval_count = max(6, round(len(encoded) * 0.12))
    eval_set, train_set = encoded[:eval_count], encoded[eval_count:]

    capability_major, _ = torch.cuda.get_device_capability(0)
    use_bf16 = torch.cuda.is_bf16_supported() and capability_major >= 8
    compute_dtype = torch.bfloat16 if use_bf16 else torch.float16
    gpu_gib = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
    gpu_memory_limit = f"{max(5, int(gpu_gib * 0.90))}GiB"
    quantization = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=compute_dtype,
    )
    model = AutoModelForMultimodalLM.from_pretrained(
        args.model,
        quantization_config=quantization,
        device_map="auto",
        max_memory={0: gpu_memory_limit, "cpu": "10GiB"},
        low_cpu_mem_usage=True,
        attn_implementation="sdpa",
    )
    model_input_device = model.get_input_embeddings().weight.device
    if model_input_device.type != "cuda":
        raise RuntimeError(
            f"The language embeddings loaded on {model_input_device}, not the assigned Google CUDA GPU."
        )
    device_map = getattr(model, "hf_device_map", {}) or {}
    language_cpu_offload = [
        name
        for name, placement in device_map.items()
        if str(placement).lower() in {"cpu", "disk"}
        and not any(part in name.lower() for part in ("visual", "vision", "merger", "projector"))
    ]
    if language_cpu_offload:
        raise RuntimeError(
            "Language layers were placed on CPU/disk; refusing a slow or partial CPU training run. "
            f"Offloaded modules: {language_cpu_offload[:8]}"
        )
    if device_map:
        from collections import Counter

        print("Model device placement:", json.dumps(Counter(str(value) for value in device_map.values()), ensure_ascii=False))
    for name, parameter in model.named_parameters():
        if any(part in name.lower() for part in ("visual", "vision", "merger", "projector")):
            parameter.requires_grad_(False)
    use_gradient_checkpointing = args.gradient_checkpointing == "on" and not args.auto_micro_batch
    model = prepare_model_for_kbit_training(
        model,
        use_gradient_checkpointing=use_gradient_checkpointing,
    )
    model.config.use_cache = False
    targets = choose_language_lora_targets(model)
    if args.init_adapter:
        model = PeftModel.from_pretrained(model, args.init_adapter, is_trainable=True)
    else:
        model = get_peft_model(
            model,
            LoraConfig(
                task_type="CAUSAL_LM",
                target_modules=targets,
                r=16,
                lora_alpha=32,
                lora_dropout=0.05,
                bias="none",
            ),
        )
    model.print_trainable_parameters()
    print(f"CUDA memory after model/LoRA load: {torch.cuda.memory_allocated() / 1024**3:.2f} GiB")
    collator = PcCollator(processor.tokenizer.pad_token_id)
    batch_benchmark = None
    if args.auto_micro_batch:
        profile_dir = args.checkpoint_backup_dir or args.output
        profile_path = profile_dir / "micro_batch_profile.json"
        if resume_from_checkpoint:
            if not profile_path.is_file():
                raise FileNotFoundError(
                    f"Dynamic batch profile is missing; refusing an unsafe resume: {profile_path}"
                )
            batch_profile = json.loads(profile_path.read_text(encoding="utf-8"))
            expected_profile = {
                "gpu_name": torch.cuda.get_device_name(0),
                "gpu_total_memory_gib": round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 3),
                "effective_batch_size": args.effective_batch_size,
                "max_micro_batch_size": args.max_micro_batch_size,
                "gpu_memory_utilization": args.gpu_memory_utilization,
            }
            mismatches = {
                key: {"saved": batch_profile.get(key), "current": value}
                for key, value in expected_profile.items()
                if batch_profile.get(key) != value
            }
            if mismatches:
                raise ValueError(
                    "Google GPU/profile changed since the checkpoint; start a new RUN_NAME instead of resuming: "
                    + json.dumps(mismatches, ensure_ascii=False)
                )
            current_free_gib = torch.cuda.mem_get_info(0)[0] / (1024**3)
            saved_free_gib = float(
                batch_profile.get("benchmark", {}).get("free_memory_before_benchmark_gib", 0.0)
            )
            if saved_free_gib and current_free_gib < saved_free_gib * 0.85:
                raise RuntimeError(
                    f"Free VRAM now {current_free_gib:.2f} GiB is below the batch-profile reserve "
                    f"({saved_free_gib * 0.85:.2f} GiB); reconnect a clean Google GPU runtime before resuming."
                )
            args.micro_batch_size = int(batch_profile["selected_micro_batch_size"])
            use_gradient_checkpointing = bool(batch_profile["selected_gradient_checkpointing"])
            set_gradient_checkpointing(model, use_gradient_checkpointing)
            batch_benchmark = batch_profile["benchmark"]
            print("Reusing verified micro-batch profile:", json.dumps(batch_profile, ensure_ascii=False))
        else:
            args.micro_batch_size, use_gradient_checkpointing, batch_benchmark = benchmark_micro_batch_sizes(
                model=model,
                train_set=train_set,
                collator=collator,
                effective_batch_size=args.effective_batch_size,
                max_micro_batch_size=args.max_micro_batch_size,
                gpu_memory_utilization=args.gpu_memory_utilization,
                compute_dtype=compute_dtype,
            )
            batch_profile = {
                "gpu_name": torch.cuda.get_device_name(0),
                "gpu_total_memory_gib": round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 3),
                "effective_batch_size": args.effective_batch_size,
                "max_micro_batch_size": args.max_micro_batch_size,
                "gpu_memory_utilization": args.gpu_memory_utilization,
                "selected_micro_batch_size": args.micro_batch_size,
                "selected_gradient_checkpointing": use_gradient_checkpointing,
                "benchmark": batch_benchmark,
            }
            profile_dir.mkdir(parents=True, exist_ok=True)
            write_json_atomic(profile_path, batch_profile)
    if args.effective_batch_size % args.micro_batch_size:
        raise ValueError("Selected micro-batch size must divide --effective-batch-size")
    gradient_accumulation_steps = args.effective_batch_size // args.micro_batch_size
    print(
        f"Selected micro-batch size: {args.micro_batch_size}; effective batch size: "
        f"{args.effective_batch_size}; gradient accumulation: {gradient_accumulation_steps}; "
        f"gradient checkpointing: {use_gradient_checkpointing}"
    )

    dataloader_options = {
        "dataloader_num_workers": args.dataloader_num_workers,
        "dataloader_pin_memory": True,
        "dataloader_persistent_workers": args.dataloader_num_workers > 0,
    }
    if args.dataloader_num_workers > 0:
        dataloader_options["dataloader_prefetch_factor"] = 2
    training_args = TrainingArguments(
        output_dir=str(args.output),
        num_train_epochs=args.epochs,
        per_device_train_batch_size=args.micro_batch_size,
        per_device_eval_batch_size=args.micro_batch_size,
        gradient_accumulation_steps=gradient_accumulation_steps,
        learning_rate=args.learning_rate,
        warmup_steps=3,
        weight_decay=0.01,
        logging_steps=args.logging_steps,
        eval_strategy="steps",
        eval_steps=args.eval_steps,
        save_strategy="steps",
        save_steps=args.save_steps,
        save_total_limit=2,
        load_best_model_at_end=True,
        metric_for_best_model="eval_loss",
        greater_is_better=False,
        bf16=use_bf16,
        fp16=not use_bf16,
        gradient_checkpointing=use_gradient_checkpointing,
        gradient_checkpointing_kwargs={"use_reentrant": False},
        optim="paged_adamw_8bit",
        train_sampling_strategy=args.train_sampling_strategy,
        accelerator_config={"non_blocking": True},
        remove_unused_columns=False,
        report_to=["tensorboard"] if args.report_to == "tensorboard" else "none",
        seed=42,
        **dataloader_options,
    )
    backup_callback = None
    callbacks = []
    if args.early_stopping_patience:
        callbacks.append(EarlyStoppingCallback(
            early_stopping_patience=args.early_stopping_patience,
            early_stopping_threshold=0.0,
        ))
    if args.checkpoint_backup_dir:
        backup_callback = ColabPersistenceCallback(args.output, args.checkpoint_backup_dir)
        callbacks.append(backup_callback)
    trainer = Trainer(
        model=model,
        args=training_args,
        train_dataset=train_set,
        eval_dataset=eval_set,
        data_collator=PcCollator(processor.tokenizer.pad_token_id),
        callbacks=callbacks,
    )

    training_tokens_per_epoch = sum(
        int(row["attention_mask"].sum().item()) for row in train_set
    )
    torch.cuda.reset_peak_memory_stats()
    result = trainer.train(resume_from_checkpoint=resume_from_checkpoint)
    training_peak_allocated_gib = torch.cuda.max_memory_allocated() / (1024**3)
    training_peak_reserved_gib = torch.cuda.max_memory_reserved() / (1024**3)
    trainer.save_model(str(args.output))
    processor.save_pretrained(args.output)
    metrics = {**result.metrics, **trainer.evaluate()}
    actual_epochs = float(trainer.state.epoch or args.epochs)
    train_runtime = float(result.metrics.get("train_runtime", 0.0))
    metrics.update({
        "model_id": args.model,
        "initialized_from_adapter": str(args.init_adapter) if args.init_adapter else None,
        "resumed_from_checkpoint": str(resume_from_checkpoint) if resume_from_checkpoint else None,
        "quantization": "4-bit NF4 double quantization",
        "compute_dtype": "bfloat16" if use_bf16 else "float16",
        "examples": len(encoded),
        "train_examples": len(train_set),
        "eval_examples": len(eval_set),
        "micro_batch_size": args.micro_batch_size,
        "effective_batch_size": args.effective_batch_size,
        "gradient_accumulation_steps": gradient_accumulation_steps,
        "gradient_checkpointing": use_gradient_checkpointing,
        "auto_micro_batch": args.auto_micro_batch,
        "max_micro_batch_size": args.max_micro_batch_size,
        "gpu_memory_utilization_safety_ceiling": args.gpu_memory_utilization,
        "micro_batch_benchmark": batch_benchmark,
        "train_sampling_strategy": args.train_sampling_strategy,
        "dataloader_num_workers": args.dataloader_num_workers,
        "dataloader_pin_memory": True,
        "gpu_device_name": torch.cuda.get_device_name(0),
        "gpu_total_memory_gib": round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 3),
        "training_peak_allocated_gib": round(training_peak_allocated_gib, 3),
        "training_peak_reserved_gib": round(training_peak_reserved_gib, 3),
        "training_tokens_per_epoch": training_tokens_per_epoch,
        "training_tokens_seen_estimate": round(training_tokens_per_epoch * actual_epochs),
        "training_tokens_per_second_estimate": round(training_tokens_per_epoch * actual_epochs / train_runtime, 2) if train_runtime else None,
        "lora_targets": targets,
        "data_sha256": sha256_file(args.data),
    })
    (args.output / "training_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    if backup_callback:
        backup_callback.sync_final_artifacts(metrics)
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
