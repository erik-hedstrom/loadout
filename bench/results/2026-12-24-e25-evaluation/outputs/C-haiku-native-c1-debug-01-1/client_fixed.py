"""Fixed client: every blocking call has a deadline, framing is bounded,
and failures produce a nonzero exit code with a clear message.
"""
import os
import socket
import sys
import time

HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "9000"))
CONNECT_TIMEOUT = 5.0
IO_TIMEOUT = 5.0
MAX_LINE = 4096


class HandshakeError(Exception):
    pass


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", file=sys.stderr, flush=True)


def recv_line(sock, deadline):
    buf = b""
    while True:
        nl = buf.find(b"\n")
        if nl != -1:
            return buf[:nl]
        if len(buf) > MAX_LINE:
            raise HandshakeError(f"reply longer than {MAX_LINE} bytes without newline")
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise HandshakeError(f"no complete reply within {IO_TIMEOUT}s; got {buf!r}")
        sock.settimeout(remaining)
        try:
            chunk = sock.recv(4096)
        except socket.timeout:
            raise HandshakeError(f"timed out waiting for reply; got {buf!r}") from None
        if not chunk:
            raise HandshakeError(f"server closed before newline; got {buf!r}")
        buf += chunk


def main():
    try:
        sock = socket.create_connection((HOST, PORT), timeout=CONNECT_TIMEOUT)
    except OSError as exc:
        log(f"connect failed: {exc}")
        return 2
    print("connected", flush=True)

    with sock:
        try:
            sock.settimeout(IO_TIMEOUT)
            sock.sendall(b"HELLO client/1.0\n")
            reply = recv_line(sock, time.monotonic() + IO_TIMEOUT)
        except (HandshakeError, OSError) as exc:
            log(f"handshake failed: {exc}")
            return 1

    if reply != b"WELCOME":
        log(f"handshake failed: unexpected reply {reply!r}")
        return 1
    print("handshake complete", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
