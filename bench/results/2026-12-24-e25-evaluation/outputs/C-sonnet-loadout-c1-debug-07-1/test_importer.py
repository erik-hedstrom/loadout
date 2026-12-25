"""Set IMPORTER=importer_before to run these against the pre-fix code."""
import importlib
import os
import sqlite3
import tempfile
import unittest

importer = importlib.import_module(os.environ.get("IMPORTER", "importer"))

HEADER = "customer_id,name,email\r\n"
ROWS = (
    "1001,Anna Berg,anna.berg@example.com\r\n"
    "1002,José Álvarez,jose.alvarez@example.com\r\n"
    "1003,Zoë Åström,zoe.astrom@example.com\r\n"
)
NAMES = ["Anna Berg", "José Álvarez", "Zoë Åström"]


class ImportTest(unittest.TestCase):
    def run_import(self, data):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "customers.csv")
            with open(path, "wb") as f:
                f.write(data)
            conn = sqlite3.connect(":memory:")
            self.addCleanup(conn.close)
            result = importer.import_file(path, conn)
        names = [r[0] for r in conn.execute("SELECT name FROM customers ORDER BY customer_id")]
        return result, names

    def assert_all_imported(self, encoding):
        result, names = self.run_import((HEADER + ROWS).encode(encoding))
        self.assertEqual(names, NAMES)
        self.assertEqual(result, {"imported": 3, "rejected": 0})

    def test_windows_1252_accented_names_are_imported(self):  # the regression
        self.assert_all_imported("cp1252")

    def test_utf8(self):
        self.assert_all_imported("utf-8")

    def test_utf8_with_bom(self):
        self.assert_all_imported("utf-8-sig")

    def test_damaged_line_in_utf8_file_is_rejected_and_logged(self):
        data = (HEADER + ROWS).encode("utf-8") + b"1004,Bad\xff,bad@example.com\r\n"
        with self.assertLogs("nightly_import", "WARNING") as logs:
            result, names = self.run_import(data)
        self.assertEqual(names, NAMES)
        self.assertEqual(result, {"imported": 3, "rejected": 1})
        self.assertIn("line 5 rejected: undecodable bytes", logs.output[0])

    def test_invalid_row_is_still_rejected(self):
        data = (HEADER + "1001,,x@example.com\r\n1002,Anna Berg,nope\r\n").encode("utf-8")
        result, names = self.run_import(data)
        self.assertEqual(names, [])
        self.assertEqual(result, {"imported": 0, "rejected": 2})


if __name__ == "__main__":
    unittest.main()
