import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "training" / "create_open_parts_notebook_v27.py"
SPEC = importlib.util.spec_from_file_location("create_open_parts_notebook_v27", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC) if SPEC else None
if SPEC and SPEC.loader:
    SPEC.loader.exec_module(MODULE)


class OpenPartsNotebookTests(unittest.TestCase):
    def test_v27_is_a_clean_versioned_copy_that_uses_the_open_parts_data(self):
        source = ROOT / "PCBUILD_Colab_QLoRA_v26_2B_BiosRepair.ipynb"
        bundle = ROOT / "training" / "colab-bundles" / "pcbuild-colab-bundle-v27-open-parts.zip"
        original = source.read_bytes()
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "v27.ipynb"
            result = MODULE.generate_notebook(source, bundle, output)
            notebook = json.loads(output.read_text(encoding="utf-8"))

        self.assertEqual(source.read_bytes(), original)
        self.assertEqual(result["sha256"], MODULE.sha256_file(bundle))
        self.assertEqual(notebook["cells"][0]["cell_type"], "markdown")
        all_sources = ["".join(cell.get("source", [])) for cell in notebook["cells"]]
        self.assertIn("pcbuild-colab-bundle-v27-open-parts.zip", all_sources[2])
        self.assertIn(result["sha256"], all_sources[2])
        self.assertIn("pc_external_parts_sft_2026.jsonl", all_sources[6])
        self.assertIn("pc_colab_sft_v27_open_parts.jsonl", all_sources[6])
        self.assertIn("len(rows) == 2374", all_sources[6])
        self.assertIn("PARENT_RUN_NAME = BASELINE_RUN_NAME", all_sources[6])
        self.assertIn("v11 seed metrics missing from verified bundle", all_sources[6])
        self.assertNotIn("Completed v25 adapter missing from Google Drive", all_sources[6])
        self.assertIn("v27-open-parts-colab-intensive", all_sources[6])
        self.assertIn('"target_validation_loss": TARGET_VALIDATION_LOSS', all_sources[6])
        self.assertIn("Select Kernel → Colab → Auto Connect", all_sources[3])
        self.assertIn("COLAB_DRIVE.is_dir()", all_sources[4])
        self.assertIn("refuses to use a local GPU", all_sources[4])
        self.assertIn("TRAIN_EPOCHS = 6", all_sources[4])
        self.assertIn("TARGET_VALIDATION_LOSS = 0.5", all_sources[4])
        self.assertIn("validation_loss >= TARGET_VALIDATION_LOSS", all_sources[13])
        self.assertTrue(all(cell.get("execution_count") is None and not cell.get("outputs") for cell in notebook["cells"] if cell["cell_type"] == "code"))


if __name__ == "__main__":
    unittest.main()
