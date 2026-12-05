# Open PC-parts training supplement

This is a training-only reference corpus. It is not imported into SQL and must not be treated as the live catalog. The app must continue to obtain catalog, prices, compatibility and PSU results from SQL.

## Generated data

- `training/data/external_parts_2026/pc_parts_reference_full.jsonl`: deduplicated, price-stripped PC-part reference records.
- `training/data/pc_external_parts_sft_2026.jsonl`: 2,000 deterministic Vietnamese context-grounded SFT examples for Colab.
- `training/data/external_parts_2026/manifest.json`: pinned source commits, record counts, exclusions, SHA-256 digests and transformation summary.
- `training/data/external_parts_2026/licenses/`: copies of the upstream license texts.

The generated corpus contains 45,525 raw reference records: 45,428 retained PCPartPicker-derived rows and 97 linked TechFuelHQ rows. The 2,000-example SFT set uses a deterministic category-balanced sample of 1,903 PCPartPicker rows plus all 97 TechFuelHQ rows with per-record source links. The 29 TechFuelHQ rows without per-record source URLs are excluded from SFT. There are nine PC-part categories: CPU, CPU cooler, motherboard, RAM, storage, GPU, PSU, case and case fan.

All fields whose names contain `price` or `cost` are removed. TechFuelHQ editorial performance tiers, use cases and notes are also excluded. The SFT prompts label every record as static reference context, and the answers direct the model to SQL for current catalog facts, price and compatibility. This improves data volume, not factual authority; the upstream records may still contain omissions or errors.

No account records, conversations, scans, evaluation-suite prompts or user images are used. The existing held-out behavioral and vision suites remain outside the training corpus.

## Sources and attribution

1. `docyx/pc-part-dataset`, pinned commit `c52a04ca9465c83997ed335f7767b09a2005dd26`, MIT-licensed repository. Its published snapshot was last updated 2025-07-23 and is described as scraped from PCPartPicker. We use only the nine component categories above, drop price/cost fields, remove empty-spec rows and deduplicate identical non-price records. The repository license is included locally; review underlying source-site terms before redistribution or external commercial use.
2. `iBlessi/pc-builder-parts` / TechFuelHQ, pinned commit `bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304`, CC BY 4.0. Attribution: “TechFuelHQ PC Builder Parts Dataset (CC BY 4.0), https://techfuelhq.com/tools/pc-builder/”. We use only records with a per-record source URL, omit editorial fields and do not use its data as a substitute for SQL.

Upstream references: https://github.com/docyx/pc-part-dataset and https://github.com/iBlessi/pc-builder-parts

## Rebuild

Run from the repository root:

```bash
python training/prepare_open_parts_dataset.py --sft-sample-size 2000 --seed 20261115
```

The script downloads pinned snapshots and writes the raw reference corpus, SFT JSONL, licenses and manifest. The SFT file is compatible with `training/prepare_colab_dataset.py` as an `--additional-corrections` input; the versioned v27 Colab notebook uses it without altering the existing v26 notebook.

## Limitations

- The larger dataset is a 2025 snapshot and is not a Vietnamese price catalog.
- The 2026 source has 126 curated items overall, but only 97 include per-item source links; its compatibility heuristic and editorial rankings are intentionally excluded.
- This is text/specification data, not a labeled image detector dataset.
- More rows do not guarantee better behavior. Run the held-out behavior suite separately and keep all app-facing factual answers grounded in current SQL.
