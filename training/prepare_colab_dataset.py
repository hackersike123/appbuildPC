"""Combine the reviewed general and correction examples for Colab QLoRA."""

import argparse
import json
import os
from pathlib import Path


ROOT = Path(__file__).parent


def read_rows(path: Path, source: str, strict_system: str | None = None) -> list[dict]:
    rows = []
    with path.open(encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, start=1):
            if not line.strip():
                continue
            row = json.loads(line)
            messages = row.get("messages")
            if not isinstance(messages, list):
                raise ValueError(f"Expected a messages list at {path}:{line_number}")
            roles = [message.get("role") for message in messages]
            if roles == ["user", "assistant"] and strict_system:
                messages = [{"role": "system", "content": strict_system}, *messages]
                row["messages"] = messages
            elif roles != ["system", "user", "assistant"]:
                raise ValueError(f"Unexpected message roles at {path}:{line_number}")
            if any(not isinstance(message.get("content"), str) or not message["content"].strip() for message in messages):
                raise ValueError(f"Empty or non-text message at {path}:{line_number}")
            if strict_system and messages[0]["content"] != strict_system:
                raise ValueError(f"Correction source must use the strict v12 system prompt at {path}:{line_number}")
            rows.append({"messages": messages, "source": source})
    if not rows:
        raise ValueError(f"No examples found in {path}")
    return rows


def normalized_prompt(row: dict) -> str:
    return " ".join(row["messages"][1]["content"].split()).casefold()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--general", type=Path, default=ROOT / "data" / "pc_sft.jsonl")
    parser.add_argument("--corrections", type=Path, default=ROOT / "data" / "pc_safety_v12.jsonl")
    parser.add_argument(
        "--additional-corrections",
        type=Path,
        action="append",
        default=[],
        help="Additional user/assistant JSONL correction file; can be repeated.",
    )
    parser.add_argument(
        "--system-prompt-file",
        type=Path,
        default=None,
        help="Optional concise system prompt to apply consistently to all merged examples.",
    )
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "pc_colab_sft.jsonl")
    args = parser.parse_args()

    general_rows = read_rows(args.general, "pc_sft")
    correction_rows = read_rows(args.corrections, "pc_safety_v12")
    general_systems = {row["messages"][0]["content"] for row in general_rows}
    correction_systems = {row["messages"][0]["content"] for row in correction_rows}
    if len(general_systems) != 1 or len(correction_systems) != 1:
        raise ValueError("Each source must use one consistent system prompt")

    # Apply the stricter corrective prompt to general examples too, so the model
    # does not learn conflicting safety rules from mixed system messages.
    strict_system = correction_rows[0]["messages"][0]["content"]
    additional_rows = []
    for path in args.additional_corrections:
        additional_rows.extend(read_rows(path, path.stem, strict_system))
    for row in general_rows:
        row["messages"][0]["content"] = strict_system
    rows = general_rows + correction_rows + additional_rows
    if args.system_prompt_file:
        system_prompt = args.system_prompt_file.read_text(encoding="utf-8").strip()
        if not system_prompt:
            raise ValueError(f"System prompt file is empty: {args.system_prompt_file}")
        for row in rows:
            row["messages"][0]["content"] = system_prompt
    prompts = [normalized_prompt(row) for row in rows]
    if len(set(prompts)) != len(prompts):
        raise ValueError("Duplicate user prompts found across the Colab training sources")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_name(f".{args.output.name}.{os.getpid()}.tmp")
    with temporary.open("w", encoding="utf-8", newline="\n") as stream:
        for row in rows:
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")
    temporary.replace(args.output)
    print(json.dumps({
        "output": str(args.output),
        "general_examples": sum(row["source"] == "pc_sft" for row in rows),
        "correction_examples": sum(row["source"] == "pc_safety_v12" for row in rows),
        "additional_correction_examples": len(additional_rows),
        "additional_correction_sources": {
            path.stem: sum(row["source"] == path.stem for row in additional_rows)
            for path in args.additional_corrections
        },
        "system_prompt_file": str(args.system_prompt_file) if args.system_prompt_file else None,
        "total_examples": len(rows),
        "unique_user_prompts": len(set(prompts)),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
