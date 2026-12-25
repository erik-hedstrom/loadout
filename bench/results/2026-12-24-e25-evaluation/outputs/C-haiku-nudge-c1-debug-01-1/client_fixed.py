"""Fixed client: every socket operation has a deadline, and failures exit non-zero.

Exit codes: 0 success, 2 connect failed, 3 timed out, 4 protocol/EOF error.
"""
import socket
import sys

HOST = "127.0.0.1"
PORT = 9009
CONNECT_TIMEOUT = 5.0
IO_TIMEOUT = 5.0
MAX_LINE = 4096


def read_line(sock):
    buf = bytearray()
    while b"\n" not in buf:
        if len(buf) > MAX_LINE:
            raise ValueError(f"no newline within {MAX_LINE} bytes")
        chunk = sock.recv(1024)  # raises TimeoutError after the socket timeout
        if not chunk:
            raise ConnectionError(f"server closed after {bytes(buf)!r}")
        buf += chunk
    # Bytes after the first newline are dropped here. A pipelined protocol
    # would need to keep them for the next read.
    return bytes(buf).partition(b"\n")[0].decode(errors="replace").strip()


def handshake(host=HOST, port=PORT, io_timeout=IO_TIMEOUT):
    try:
        sock = socket.create_connection((host, port), timeout=CONNECT_TIMEOUT)
    except OSError as e:
        print(f"connect failed: {e}", file=sys.stderr)
        return 2
    print("connected.", flush=True)
    try:
        with sock:
            sock.settimeout(io_timeout)
            banner = read_line(sock)
            print(f"banner: {banner}", flush=True)
            sock.sendall(b"HELLO client\n")
            reply = read_line(sock)
            if reply != "OK":
                raise ValueError(f"unexpected reply {reply!r}")
    except (socket.timeout, TimeoutError):
        print(f"handshake timed out after {io_timeout}s", file=sys.stderr)
        return 3
    except (OSError, ValueError) as e:
        print(f"handshake failed: {e}", file=sys.stderr)
        return 4
    print("handshake complete.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(handshake())
