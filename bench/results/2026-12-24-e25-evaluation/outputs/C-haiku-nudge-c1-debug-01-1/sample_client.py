"""Sample stand-in for the user's script (we don't have the real one yet).

Prints "connected." once TCP is up, then runs a line-based handshake.
Bug: read_line() has no socket timeout and waits for "\n", which the
server never sends in "stall" mode, so it blocks forever after "connected.".
"""
import socket
import sys

HOST = "127.0.0.1"
PORT = 9009


def read_line(sock):
    buf = b""
    while b"\n" not in buf:
        chunk = sock.recv(1024)  # blocks forever: no timeout set
        if not chunk:
            raise ConnectionError("server closed connection")
        buf += chunk
    return buf.partition(b"\n")[0].decode(errors="replace").strip()


def main():
    sock = socket.create_connection((HOST, PORT))
    print("connected.", flush=True)
    banner = read_line(sock)            # <- the hang happens here
    print(f"banner: {banner}", flush=True)
    sock.sendall(b"HELLO client\n")
    reply = read_line(sock)
    print(f"reply: {reply}", flush=True)
    sock.close()
    print("done.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
