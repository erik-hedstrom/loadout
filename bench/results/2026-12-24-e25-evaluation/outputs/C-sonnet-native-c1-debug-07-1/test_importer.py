"""Regression tests. Set IMPORTER=importer_before to run them against the buggy version."""
import codecs
import importlib
import os
import sqlite3
import tempfile
import unittest

importer = importlib.import_module(os.environ.get("IMPORTER", "importer"))


class ImportEncodingTest(unittest.TestCase):
    def run_bytes(self, data):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "customers.csv")
            with open(path, "wb") as f:
                f.write(data)
            conn = sqlite3.connect(":memory:")
            self.addCleanup(conn.close)
            with self.assertLogs("nightly_import", level="INFO") as logs:
                importer.log.info("start")  # assertLogs needs at least one record
                stats = importer.run_import(path, conn)
        names = [r[0] for r in conn.execute("SELECT name FROM customers ORDER BY id")]
        warnings = [r.getMessage() for r in logs.records if r.levelname == "WARNING"]
        return stats, names, warnings

    def test_windows_1252_accented_names_are_imported_exactly(self):
        data = (
            "id,name,email\r\n"
            "1001,Anna Smith,anna@example.com\r\n"
            "1002,José Núñez,jose@example.com\r\n"
            '1003,"Brontë, Zoë",zoe@example.com\r\n'
            "1004,Bad Email,not-an-email\r\n"
        ).encode("cp1252")
        stats, names, warnings = self.run_bytes(data)
        self.assertEqual(names, ["Anna Smith", "José Núñez", "Brontë, Zoë"])
        self.assertEqual(stats, {"imported": 3, "rejected": 1})
        self.assertEqual(warnings, ["line 5 rejected: invalid email"])

    def test_utf8_with_bom_still_works(self):
        data = codecs.BOM_UTF8 + "id,name,email\n1,José Núñez,j@example.com\n".encode("utf-8")
        stats, names, warnings = self.run_bytes(data)
        self.assertEqual(names, ["José Núñez"])
        self.assertEqual(stats, {"imported": 1, "rejected": 0})
        self.assertEqual(warnings, [])

    def test_damaged_line_in_utf8_file_is_rejected_and_logged(self):
        data = (
            "id,name,email\n1,Zoë,z@example.com\n".encode("utf-8")
            + b"2,Jos\xe9,j@example.com\n"
        )
        stats, names, warnings = self.run_bytes(data)
        self.assertEqual(names, ["Zoë"])
        self.assertEqual(stats, {"imported": 1, "rejected": 1})
        self.assertEqual(len(warnings), 1)
        self.assertIn("line 3 rejected", warnings[0])

    def test_byte_undefined_in_windows_1252_is_rejected_and_logged(self):
        data = (
            b"id,name,email\n"
            b"1,Jos\xe9,j@example.com\n"
            b"2,Bad\x81Byte,b@example.com\n"
        )
        stats, names, warnings = self.run_bytes(data)
        self.assertEqual(names, ["José"])
        self.assertEqual(stats, {"imported": 1, "rejected": 1})
        self.assertEqual(len(warnings), 1)
        self.assertIn("line 3 rejected", warnings[0])


if __name__ == "__main__":
    unittest.main()
