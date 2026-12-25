"""Stand-in for your script (the real one is not attached).

Prints 'connected' once TCP connect() returns, then runs an application
handshake. The reply read has NO timeout and waits for a newline, so a
silent or partial server blocks it forever. This is the bug to find.

Run:        py -u -X faulthandler sample_client.py
Watchdog:   set WATCHDOG_SECS=5 -> after 5 s, dump every thread's stack to
            stderr and exit. (PowerShell: $env:WATCHDOG_SECS=5)
"""
import faulthandler
import os
import socket
import sys
import time

HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "9000"))


def log(msg):
    # stderr + flush: progress is visible even if stdout is piped/buffered
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", file=sys.stderr, flush=True)


def recv_line(sock):
    buf = b""
    while b"\n" not in buf:
        chunk = sock.recv(4096)  # blocking I/O, no timeout
        if not chunk:
            raise ConnectionError("server closed connection")
        log(f"recv {chunk!r}")
        buf += chunk
    return buf.split(b"\n", 1)[0]


def main():
    watchdog = os.environ.get("WATCHDOG_SECS")
    if watchdog:
        faulthandler.dump_traceback_later(float(watchdog), exit=True)

    log("calling connect()")
    sock = socket.create_connection((HOST, PORT))
    print("connected", flush=True)

    log("sending HELLO")
    sock.sendall(b"HELLO client/1.0\n")

    log("waiting for WELCOME")
    reply = recv_line(sock)
    log(f"reply: {reply!r}")
    print("handshake complete", flush=True)
    sock.close()


if __name__ == "__main__":
    main()
