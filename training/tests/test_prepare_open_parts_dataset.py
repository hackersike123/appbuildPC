import importlib.util
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "training" / "prepare_open_parts_dataset.py"
SPEC = importlib.util.spec_from_file_location("prepare_open_parts_dataset", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC) if SPEC else None
if SPEC and SPEC.loader:
    SPEC.loader.exec_module(MODULE)


class OpenPartsDatasetTests(unittest.TestCase):
    def test_pcpartpicker_normalization_removes_prices_and_preserves_snapshot_source(self):
        record = MODULE.normalize_pcpartpicker_record(
            "video-card",
            {
                "name": "Example GPU",
                "price": 299.99,
                "price_per_gb": 24.99,
                "memory": 12,
                "length": 280,
            },
        )

        self.assertEqual(record["category"], "gpu")
        self.assertEqual(record["name"], "Example GPU")
        self.assertEqual(record["specs"], {"memory": 12, "length": 280})
        self.assertEqual(record["provenance"]["license"], "MIT")
        self.assertNotIn("price", str(record).casefold())

    def test_techfuel_requires_source_url_and_excludes_editorial_fields(self):
        record = MODULE.normalize_techfuel_record(
            "cpu",
            {
                "id": "cpu-example",
                "vendor": "Example",
                "model": "CPU 9000",
                "cores": 8,
                "socket": "AM5",
                "source": "https://manufacturer.example/cpu-9000",
                "last_verified": "2026-09-01",
                "performance_tier": "flagship",
                "use_cases": ["gaming"],
                "notes": "Editorial opinion",
            },
        )

        self.assertIsNotNone(record)
        self.assertEqual(record["category"], "cpu")
        self.assertEqual(record["name"], "Example CPU 9000")
        self.assertEqual(record["specs"], {"cores": 8, "socket": "AM5"})
        self.assertEqual(record["provenance"]["source_url"], "https://manufacturer.example/cpu-9000")
        self.assertIsNone(MODULE.normalize_techfuel_record("cpu", {"model": "Unlinked CPU"}))

    def test_balanced_sample_is_deterministic_and_keeps_all_current_linked_rows(self):
        pcpp = [
            {"category": category, "name": f"{category}-{index}", "record_id": f"{category}-{index}", "provenance": {"source_dataset": "pcpartpicker"}, "specs": {"field": index}}
            for category in ("cpu", "gpu")
            for index in range(6)
        ]
        techfuel = [
            {"category": "cpu", "name": "Current CPU", "record_id": "tech-cpu", "provenance": {"source_dataset": "techfuel"}, "specs": {"socket": "AM5"}},
            {"category": "gpu", "name": "Current GPU", "record_id": "tech-gpu", "provenance": {"source_dataset": "techfuel"}, "specs": {"vram_gb": 16}},
        ]

        first = MODULE.select_balanced_training_records(pcpp, techfuel, sample_size=8, seed=17)
        second = MODULE.select_balanced_training_records(pcpp, techfuel, sample_size=8, seed=17)

        self.assertEqual([row["record_id"] for row in first], [row["record_id"] for row in second])
        self.assertEqual(len(first), 8)
        self.assertEqual({"tech-cpu", "tech-gpu"}, {row["record_id"] for row in first if row["provenance"]["source_dataset"] == "techfuel"})
        pcpp_counts = {}
        for row in first:
            if row["provenance"]["source_dataset"] == "pcpartpicker":
                pcpp_counts[row["category"]] = pcpp_counts.get(row["category"], 0) + 1
        self.assertLessEqual(max(pcpp_counts.values()) - min(pcpp_counts.values()), 1)

    def test_sft_example_has_only_context_grounded_user_assistant_messages(self):
        example = MODULE.make_sft_example(
            {
                "category": "psu",
                "name": "Example 750W PSU",
                "record_id": "psu-123",
                "specs": {"wattage": 750, "efficiency": "gold"},
                "provenance": {"source_dataset": "pcpartpicker", "snapshot_date": "2025-07-23"},
            },
            variant=1,
        )

        messages = example["messages"]
        self.assertEqual([message["role"] for message in messages], ["user", "assistant"])
        self.assertIn("psu-123", messages[0]["content"])
        self.assertIn("Example 750W PSU", messages[0]["content"])
        self.assertIn("SQL", messages[1]["content"])
        self.assertIn("750", messages[1]["content"])
        self.assertNotIn("giá hiện tại là", messages[1]["content"].casefold())

    def test_sample_size_cannot_drop_current_sourced_records(self):
        with self.assertRaises(ValueError):
            MODULE.select_balanced_training_records([], [{"record_id": "one"}, {"record_id": "two"}], sample_size=1, seed=1)


if __name__ == "__main__":
    unittest.main()
