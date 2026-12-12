import csv
import io
import json
import unittest
from pathlib import Path
from reconcile import reconcile

ROOT = Path(__file__).resolve().parents[1] / "fixtures"
HEADER = "depot,batch_id,units\n"


class HandoffTests(unittest.TestCase):
    def sample(self, name):
        with (ROOT / name).open(newline="", encoding="utf-8") as table:
            return reconcile(table, json.loads((ROOT / "manifest.json").read_text()))

    def check(self, rows, count=1, units=0):
        return reconcile(io.StringIO(HEADER + rows), {
            "id_width": 4, "depots": {"A": {"records": count, "units": units}}
        })["findings"]

    def test_valid_cross_depot_identifier(self):
        self.assertEqual(self.sample("accepted.csv"), {"status": "pass", "findings": []})

    def test_equal_grand_total_hides_offsetting_errors(self):
        findings = self.sample("held.csv")["findings"]
        self.assertEqual([x["rule"] for x in findings], ["identifier-width", "control-units", "control-units"])
        self.assertEqual([x["observed"] for x in findings], ["42", 21, 11])

    def test_duplicate_reports_first_record(self):
        self.assertEqual(self.check("A,0001,0\nA,0001,0\n", count=2)[0]["first_record"], 2)

    def test_missing_units_indeterminate(self):
        self.assertEqual([x["rule"] for x in self.check("A,0001,\n")], ["invalid-units", "control-units"])
        self.assertIsNone(self.check("A,0001,\n")[1]["observed"])

    def test_unicode_digits_and_whitespace(self):
        for identifier in ("１２３４", " 123"):
            self.assertEqual(self.check(f"A,{identifier},0\n")[0]["rule"], "identifier-width")

    def test_arbitrary_precision(self):
        self.assertEqual(self.check("A,0001,9007199254740993\n", units=9007199254740993), [])

    def test_missing_and_extra_depot(self):
        self.assertEqual([x["rule"] for x in self.check("B,0042,0\n")], ["missing-depot", "unexpected-depot"])

    def test_record_count_with_zero_total(self):
        self.assertEqual(self.check("A,0042,0\n", count=2)[0]["rule"], "control-records")

    def test_multiline_depot_is_one_record(self):
        self.assertEqual(self.check('"A\nB",0001,0\nA,0,0\n')[0]["record"], 3)

    def test_invalid_shape_and_quoting(self):
        with self.assertRaises(ValueError):
            self.check("A,0001\n")
        with self.assertRaises(csv.Error):
            self.check('A,"unclosed,0')

    def test_fail_closed_on_wrong_header_or_invalid_manifest(self):
        with self.assertRaises(ValueError):
            reconcile(io.StringIO("depot,units,batch_id\n"), {"id_width": 4, "depots": {}})
        with self.assertRaises(ValueError):
            reconcile(io.StringIO(HEADER), {"id_width": True, "depots": {}})
