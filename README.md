# Tabular handoff

An Apache-2.0 Knolo Knowledge Pack and a small CSV reconciliation tool for teams passing a shipment snapshot from a publisher to a receiver. The same grand total can hide two depot-level errors. A spreadsheet can also change a four-character batch ID while leaving every total intact.

## Try the handoff

Use Python 3.10+ from this directory. The example uses four invented shipment records. No account or third-party Python package is needed.

```sh
python reconcile.py fixtures/manifest.json fixtures/accepted.csv
python reconcile.py fixtures/manifest.json fixtures/held.csv
python -m unittest discover -s test -v
```

The first file passes. The second returns exit code 1 and three findings. Record 2 contains `42` where four digits are required. NORTH has 21 units against an expected 20 and SOUTH has 11 against 12. Both files total 32. Exit code 2 identifies an unreadable or malformed input.

The manifest is supplied independently by the publisher. The checker reads UTF-8 CSV with an optional BOM, preserves quoted fields and leading zeros, and sums nonnegative integers exactly. The contract requires at least one row in each listed depot. It checks literal composite-key uniqueness and depot controls. A swap between two valid IDs within one depot can pass these controls.

## Reproduce the three retrievals

Use Node 22+ and npm. Installation downloads the pinned open-source packages once. Both the rebuild and the receipt checks run locally.

```sh
npm ci --ignore-scripts
npm test
```

The test builds a fresh skills image from the three notes, exports it with knolo-box, mounts it with the official stdio MCP server and queries for leading zeros, independent control totals and quarantine. It retrieves each matching note, replays and cites three redacted query receipts, compares the released pin to the rebuilt image, and checks that a changed image is rejected. Only the three directories under `skills/` contribute text to the image. To generate a new release of the evidence after editing a note, run `npm run rebuild`.

To check a shipped receipt on its own:

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/controls.receipt.json --pack evidence/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/controls.receipt.json --pack evidence/skills.v5
```

The released [image pin](evidence/pin.json), [original CLI output](evidence/cli-output.json), [sample inputs](fixtures/) and [pack source](skills/) are included. A receipt verifies the retrieval of a rule from the pinned image. The CSV checker tests the rows against the publisher's controls.

## License and provenance

The notes, example data, code and distributable pack were created for Lane 3 of the [Knolo Open-Source Challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294) using OpenAI Codex, which produced and tested the contribution. This project is licensed under [Apache-2.0](LICENSE). The npm packages are separate dependencies and retain their own licenses. The build follows the upstream [pack guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md).
