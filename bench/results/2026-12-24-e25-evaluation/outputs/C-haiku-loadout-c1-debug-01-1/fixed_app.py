"""Fixed client: connect + handshake with bounded waits and explicit failures.

Exit codes:
  0 success
  1 connect failed (refused, unreachable, connect timeout)
  2 no handshake reply within io_timeout
  3 peer closed the connection before replying (or I/O error)
  4 reply received but not the expected READY line
"""
import socket
import sys

EXIT_OK, EXIT_CONNECT, EXIT_TIMEOUT, EXIT_CLOSED, EXIT_BAD_REPLY = 0, 1, 2, 3, 4


class HandshakeError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _read_line(sock, limit=4096):
    """Read until newline. recv() may return partial data, so loop."""
    buf = b""
    while b"\n" not in buf:
        if len(buf) > limit:
            raise HandshakeError(EXIT_BAD_REPLY, "reply longer than limit without newline")
        chunk = sock.recv(4096)
        if not chunk:
            raise HandshakeError(EXIT_CLOSED, "peer closed connection before replying")
        buf += chunk
    return buf.split(b"\n", 1)[0].decode("utf-8", errors="replace").strip()


def handshake(host, port, connect_timeout=5.0, io_timeout=10.0):
    """Return the handshake reply on success; raise HandshakeError otherwise.

    io_timeout applies to each send/recv call, not to the whole handshake.
    """
    sock = None
    try:
        try:
            sock = socket.create_connection((host, port), timeout=connect_timeout)
        except OSError as exc:
            raise HandshakeError(EXIT_CONNECT, f"connect failed: {exc}") from exc

        # TCP is up. This line is progress, not proof of a usable connection.
        print("connected.", flush=True)

        sock.settimeout(io_timeout)  # every later send/recv is bounded
        try:
            sock.sendall(b"HELLO client\n")
            reply = _read_line(sock)
        except socket.timeout as exc:
            raise HandshakeError(EXIT_TIMEOUT, f"no reply within {io_timeout}s") from exc
        except OSError as exc:
            raise HandshakeError(EXIT_CLOSED, f"I/O error during handshake: {exc}") from exc

        if not reply.startswith("READY"):
            raise HandshakeError(EXIT_BAD_REPLY, f"unexpected reply: {reply!r}")
        return reply
    finally:
        if sock is not None:
            sock.close()


def main():
    host = "127.0.0.1"
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9500
    try:
        print("handshake:", handshake(host, port), flush=True)
        return EXIT_OK
    except HandshakeError as exc:
        print(f"error: {exc}", file=sys.stderr, flush=True)
        return exc.code


if __name__ == "__main__":
    sys.exit(main())
