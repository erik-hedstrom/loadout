"""Test peer for the handshake examples.

Usage: python server_stub.py PORT MODE
  silent   accepts the connection, reads nothing, replies nothing (stalled peer)
  greet    reads the client's hello line, replies 'READY'
  garbage  reads the client's hello line, replies 'NOPE'
"""
import socket
import sys
import time

port = int(sys.argv[1])
mode = sys.argv[2]

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", port))
    srv.listen(5)
    print(f"stub listening on 127.0.0.1:{port} mode={mode}", flush=True)
    while True:
        conn, _ = srv.accept()
        with conn:
            try:
                if mode == "silent":
                    time.sleep(60)  # hold the socket open, say nothing
                else:
                    conn.recv(4096)
                    conn.sendall(b"READY\n" if mode == "greet" else b"NOPE\n")
            except OSError:
                pass  # client went away; keep serving
