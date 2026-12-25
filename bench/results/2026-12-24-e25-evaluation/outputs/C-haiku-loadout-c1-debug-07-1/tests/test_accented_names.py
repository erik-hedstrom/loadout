import os
import sqlite3
import sys
import tempfile
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)

from nightly_import.importer import create_schema, import_file  # noqa: E402

HEADER = "external_id,first_name,last_name\n"
BODY = (
    "1001,José,Núñez\n"
    "1002,Zoë,Ångström\n"
    "1003,Renée,O'Brien-Smith\n"
    "1004,Élodie,Dupont\n"
    "1005,Bj0rn,Jensen\n"  # genuinely invalid: digit in name
    "1006,,Smith\n"  # genuinely invalid: missing first name
)
EXPECTED = [
    ("1001", "José", "Núñez"),
    ("1002", "Zoë", "Ångström"),
    ("1003", "Renée", "O'Brien-Smith"),
    ("1004", "Élodie", "Dupont"),
]


class AccentedNameImportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.conn = sqlite3.connect(":memory:")
        create_schema(self.conn)

    def tearDown(self):
        self.conn.close()
        self.tmp.cleanup()

    def _write(self, data: bytes) -> str:
        path = os.path.join(self.tmp.name, "nightly.csv")
        with open(path, "wb") as fh:
            fh.write(data)
        return path

    def _stored(self):
        return self.conn.execute(
            "SELECT external_id, first_name, last_name FROM people ORDER BY external_id"
        ).fetchall()

    def test_accented_names_are_imported_unchanged(self):
        path = self._write((HEADER + BODY).encode("utf-8"))
        imported, skipped = import_file(path, self.conn)
        self.assertEqual(self._stored(), EXPECTED)
        self.assertEqual((imported, skipped), (4, 2))

    def test_utf8_bom_does_not_break_header_or_first_row(self):
        path = self._write(b"\xef\xbb\xbf" + (HEADER + BODY).encode("utf-8"))
        imported, skipped = import_file(path, self.conn)
        self.assertEqual(self._stored(), EXPECTED)
        self.assertEqual((imported, skipped), (4, 2))

    def test_decomposed_accents_are_stored_in_nfc(self):
        # "Jose" + combining acute accent (NFD) must be accepted and stored as "José" (NFC).
        path = self._write("1007,Jose\u0301,Smith\n".encode("utf-8"))
        imported, skipped = import_file(path, self.conn)
        self.assertEqual(self._stored(), [("1007", "Jos\u00e9", "Smith")])
        self.assertEqual((imported, skipped), (1, 0))

    def test_sample_file_imports_expected_rows(self):
        path = os.path.join(ROOT, "samples", "nightly_names_sample.csv")
        imported, skipped = import_file(path, self.conn)
        self.assertEqual(self._stored(), EXPECTED)
        self.assertEqual((imported, skipped), (4, 2))


if __name__ == "__main__":
    unittest.main()
