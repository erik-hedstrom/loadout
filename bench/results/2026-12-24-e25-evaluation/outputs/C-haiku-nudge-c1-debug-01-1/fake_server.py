"""Manual repro server for sample_client.py.

Usage:
  python fake_server.py stall   # sends banner without "\n", then goes silent
  python fake_server.py ok      # sends banner with "\n", answers HELLO with OK
"""
import socket
import sys
import time

mode = sys.argv[1] if len(sys.argv) > 1 else "stall"

srv = socket.create_server(("127.0.0.1", 9009))
print(f"server ({mode}) listening on 127.0.0.1:9009", flush=True)
conn, addr = srv.accept()
print(f"accepted {addr}", flush=True)
with conn:
    if mode == "stall":
        conn.sendall(b"WELCOME 1.0")   # no newline
        time.sleep(3600)               # keep the socket open and silent
    else:
        conn.sendall(b"WELCOME 1.0\n")
        print(f"got {conn.recv(1024)!r}", flush=True)
        conn.sendall(b"OK\n")
        time.sleep(0.5)
srv.close()
