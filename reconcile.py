"""Check one CSV handoff against its independent manifest. Python 3.10+."""
import argparse
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path


def reconcile(source, manifest):
    width = manifest["id_width"]
    controls = manifest["depots"]
    if type(width) is not int or not 1 <= width <= 128 or not isinstance(controls, dict):
        raise ValueError("Expected an id_width from 1 to 128 and a depots object")
    for depot, rule in controls.items():
        if not depot or not isinstance(rule, dict) or any(
            type(rule.get(field)) is not int or rule[field] < 0 for field in ("records", "units")
        ):
            raise ValueError("Each depot needs nonnegative integer records and units")
    reader = csv.reader(source, strict=True)
    if next(reader, None) != ["depot", "batch_id", "units"]:
        raise ValueError("Expected the header depot,batch_id,units in that order")
    rows, totals, seen, incomplete, findings = Counter(), Counter(), {}, set(), []
    for record, fields in enumerate(reader, 2):
        if len(fields) != 3:
            raise ValueError(f"Record {record} has {len(fields)} fields; expected 3")
        depot, identifier, quantity = fields
        rows[depot] += 1
        if len(identifier) != width or not re.fullmatch(r"[0-9]+", identifier):
            findings.append(dict(rule="identifier-width", record=record, depot=depot,
                                 expected=width, observed=identifier))
        key = (depot, identifier)
        if key in seen:
            findings.append(dict(rule="duplicate-key", record=record, depot=depot,
                                 first_record=seen[key], observed=identifier))
        else:
            seen[key] = record
        if re.fullmatch(r"[0-9]+", quantity):
            totals[depot] += int(quantity)
        else:
            incomplete.add(depot)
            findings.append(dict(rule="invalid-units", record=record, depot=depot, observed=quantity))
    for depot in sorted(controls.keys() | rows.keys()):
        if depot not in controls:
            findings.append(dict(rule="unexpected-depot", depot=depot))
            continue
        if depot not in rows:
            findings.append(dict(rule="missing-depot", depot=depot))
            continue
        for field, observed in (("records", rows[depot]),
                                ("units", None if depot in incomplete else totals[depot])):
            expected = controls[depot][field]
            if expected != observed:
                findings.append(dict(rule=f"control-{field}", depot=depot,
                                     expected=expected, observed=observed))
    return {"status": "hold" if findings else "pass", "findings": findings}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("csv_file", type=Path)
    args = parser.parse_args()
    try:
        with args.csv_file.open(encoding="utf-8-sig", newline="") as stream:
            report = reconcile(stream, json.loads(args.manifest.read_text(encoding="utf-8")))
    except (ValueError, OSError, KeyError, TypeError, csv.Error) as error:
        print(json.dumps({"status": "invalid-input", "reason": str(error)}))
        sys.exit(2)
    print(json.dumps(report, indent=2))
    sys.exit(0 if report["status"] == "pass" else 1)
