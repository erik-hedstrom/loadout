"""Write sample_cp1252.csv, an Excel-style Windows-1252 export."""
from pathlib import Path

TEXT = (
    "customer_id,name,email\r\n"
    "1001,Anna Berg,anna.berg@example.com\r\n"
    "1002,José Álvarez,jose.alvarez@example.com\r\n"
    "1003,Zoë Åström,zoe.astrom@example.com\r\n"
)

Path(__file__).with_name("sample_cp1252.csv").write_bytes(TEXT.encode("cp1252"))
