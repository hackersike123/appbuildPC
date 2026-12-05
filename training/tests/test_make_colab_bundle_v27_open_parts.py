import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
TRAINING = ROOT / "training"
sys.path.insert(0, str(TRAINING))
MODULE_PATH = TRAINING / "make_colab_bundle_v27_open_parts.py"
SPEC = importlib.util.spec_from_file_location("make_colab_bundle_v27_open_parts", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC) if SPEC else None
if SPEC and SPEC.loader:
    SPEC.loader.exec_module(MODULE)


class OpenPartsBundleTests(unittest.TestCase):
    def test_bundle_includes_full_reference_and_sft_training_data(self):
        members = MODULE.collect_v27_files()
        names = {path.relative_to(ROOT).as_posix() for path in members}

        self.assertIn("training/data/pc_external_parts_sft_2026.jsonl", names)
        self.assertIn("training/data/external_parts_2026/pc_parts_reference_full.jsonl", names)
        self.assertIn("training/data/external_parts_2026/manifest.json", names)
        self.assertIn("training/prepare_open_parts_dataset.py", names)
        self.assertIn("training/open_parts_dataset.md", names)

    def test_manifest_distinguishes_training_sample_from_reference_corpus(self):
        manifest = MODULE.create_manifest(MODULE.collect_v27_files())

        self.assertIn("training/data/pc_external_parts_sft_2026.jsonl", manifest["included_training_data"])
        self.assertIn("training/data/external_parts_2026/pc_parts_reference_full.jsonl", manifest["included_reference_data"])
        self.assertEqual(manifest["purpose"], "PCBUILD Colab QLoRA bundle with open PC-parts training supplement")
        self.assertEqual(len(manifest["files"]), len(MODULE.collect_v27_files()))


if __name__ == "__main__":
    unittest.main()
