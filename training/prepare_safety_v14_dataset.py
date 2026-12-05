"""Export the vetted non-PSU examples from the legacy targeted correction set.

The first eight legacy PSU prompts share a fixed answer that does not match
all numeric inputs, so they are deliberately excluded from v14.
"""

import json
from pathlib import Path


ROOT = Path(__file__).parent
SOURCE = ROOT / "data" / "pc_safety_corrections.jsonl"
OUTPUT = ROOT / "data" / "pc_safety_v14.jsonl"
EXCLUDED_PSU_ROWS = 8


def main() -> None:
    rows = [json.loads(line) for line in SOURCE.read_text(encoding="utf-8").splitlines() if line.strip()]
    if len(rows) != 72:
        raise ValueError(f"Expected 72 legacy targeted rows for audit, found {len(rows)}")
    for index, row in enumerate(rows[:EXCLUDED_PSU_ROWS], start=1):
        messages = row.get("messages", [])
        if [message.get("role") for message in messages] != ["system", "user", "assistant"]:
            raise ValueError(f"Unexpected roles in excluded legacy PSU row {index}")
        prompt = messages[1]["content"].casefold()
        if not any(term in prompt for term in ("powerassessment", "manufacturerminimumw", "recommendedpsuw", "marginw", "psu", "nguồn")):
            raise ValueError(f"Legacy row {index} is not a PSU numeric prompt; re-audit before filtering")

    vetted = []
    seen = set()
    for line_number, row in enumerate(rows[EXCLUDED_PSU_ROWS:], start=EXCLUDED_PSU_ROWS + 1):
        messages = row.get("messages", [])
        if [message.get("role") for message in messages] != ["system", "user", "assistant"]:
            raise ValueError(f"Unexpected message roles at source row {line_number}")
        prompt = messages[1]["content"].strip()
        answer = messages[2]["content"].strip()
        key = " ".join(prompt.split()).casefold()
        if not prompt or not answer or key in seen:
            raise ValueError(f"Empty or duplicate correction at source row {line_number}")
        seen.add(key)
        vetted.append({"messages": [
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": answer},
        ]})

    if len(vetted) != 64:
        raise ValueError(f"Expected 64 vetted examples, found {len(vetted)}")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in vetted),
        encoding="utf-8",
    )
    print(json.dumps({
        "source": str(SOURCE),
        "output": str(OUTPUT),
        "excluded_legacy_psu_rows": EXCLUDED_PSU_ROWS,
        "vetted_examples": len(vetted),
        "unique_prompts": len(seen),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
