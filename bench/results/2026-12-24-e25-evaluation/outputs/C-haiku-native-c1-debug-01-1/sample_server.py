"""Stand-in server for reproducing the hang. Your real server is not attached.

Usage: py sample_server.py [ok|partial|silent]
  ok      -> replies b"WELCOME\n" to HELLO
  partial -> replies b"WELC" (no newline) and then stays quiet
  silent  -> reads HELLO and sends nothing
Connections are held open so the client never sees a close.
"""
import socket
import sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "ok"
PORT = 9000

srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.bind(("127.0.0.1", PORT))
srv.listen()
print(f"server mode={MODE} listening on 127.0.0.1:{PORT}", flush=True)

held = []
while True:
    conn, addr = srv.accept()
    print("accepted", addr, flush=True)
    held.append(conn)
    conn.recv(1024)  # read HELLO
    if MODE == "ok":
        conn.sendall(b"WELCOME\n")
    elif MODE == "partial":
        conn.sendall(b"WELC")
    # silent: send nothing
