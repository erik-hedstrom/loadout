"""Regression tests for accented names in the nightly CSV import.

Run from this folder:
    python -m unittest -v                          # against the fixed importer
    IMPORTER_MODULE=importer_before python -m unittest -v   # should fail
"""
import importlib
import os
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
importer = importlib.import_module(os.environ.get("IMPORTER_MODULE", "importer"))

SAMPLE = HERE / "samples" / "customers_2026-12-24.csv"


def write_bytes(directory, data):
    path = Path(directory) / "customers.csv"
    path.write_bytes(data)
    return path


class AccentedNameImportTests(unittest.TestCase):
    def test_accented_names_are_preserved_exactly(self):
        customers = importer.import_file(SAMPLE)
        self.assertEqual(
            [c.name for c in customers],
            ["John Smith", "Zoë Brontë", "José Peña", "Renée Ødegård", "Mårten Strömberg"],
        )

    def test_nfd_input_is_normalised_to_nfc(self):
        # "José Peña" written with combining marks (NFD).
        raw = "name,email,city\nJose\u0301 Pen\u0303a,jose@example.com,Madrid\n".encode("utf-8")
        with tempfile.TemporaryDirectory() as tmp:
            customers = importer.import_file(write_bytes(tmp, raw))
        self.assertEqual([c.name for c in customers], ["José Peña"])

    def test_windows_1252_export_is_decoded_not_dropped(self):
        raw = "name,email,city\nJosé Peña,jose@example.com,Madrid\n".encode("cp1252")
        with tempfile.TemporaryDirectory() as tmp:
            customers = importer.import_file(write_bytes(tmp, raw))
        self.assertEqual([c.name for c in customers], ["José Peña"])

    def test_genuinely_invalid_rows_are_still_skipped_and_logged(self):
        with self.assertLogs(importer.log.name, level="WARNING") as captured:
            customers = importer.import_file(SAMPLE)
        # Empty name (line 7) and digits in name (line 8) are dropped, as before.
        self.assertEqual(len(customers), 5)
        self.assertTrue(any("invalid row 7" in m for m in captured.output), captured.output)
        self.assertTrue(any("invalid row 8" in m for m in captured.output), captured.output)


if __name__ == "__main__":
    unittest.main()
