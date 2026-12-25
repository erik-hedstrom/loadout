"""Instrumented copy of sample_app.py. Throwaway: delete after diagnosis.

Adds:
  - timestamped progress logs tagged [DEBUG-a4f2] (stderr)
  - a stack dump of every thread if still running after DUMP_AFTER seconds
  - timeouts, so the script fails with a message instead of hanging

Usage: python diagnose_probe.py [PORT]
Env:   DUMP_AFTER (default 5), RECV_TIMEOUT (default 10)
"""
import faulthandler
import os
import socket
import sys
import time

HOST = "127.0.0.1"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 9500
DUMP_AFTER = float(os.environ.get("DUMP_AFTER", "5"))
RECV_TIMEOUT = float(os.environ.get("RECV_TIMEOUT", "10"))
T0 = time.monotonic()


def log(msg):
    print(f"[DEBUG-a4f2] {time.monotonic() - T0:7.3f}s {msg}", file=sys.stderr, flush=True)


def main():
    sock = None
    # If still running after DUMP_AFTER seconds, print the stack of every thread.
    # The top frame of the blocked thread is the line that is waiting.
    faulthandler.dump_traceback_later(DUMP_AFTER, exit=False, file=sys.stderr)
    try:
        log("connect start")
        sock = socket.create_connection((HOST, PORT), timeout=5)
        log("TCP connect done")
        print("connected.", flush=True)

        sock.settimeout(RECV_TIMEOUT)
        log("send hello")
        sock.sendall(b"HELLO client\n")
        log(f"recv start (timeout={RECV_TIMEOUT}s)")
        try:
            reply = sock.recv(4096)
        except socket.timeout:
            log("TIMEOUT: no handshake reply -> peer accepted TCP but is silent")
            return 2
        log(f"recv returned {len(reply)} bytes")
        if not reply:
            log("peer closed the connection without replying")
            return 3
        print("handshake reply:", reply.decode().strip())
        return 0
    except OSError as exc:
        log(f"socket error: {exc!r}")
        return 1
    finally:
        faulthandler.cancel_dump_traceback_later()
        if sock is not None:
            sock.close()


if __name__ == "__main__":
    sys.exit(main())
