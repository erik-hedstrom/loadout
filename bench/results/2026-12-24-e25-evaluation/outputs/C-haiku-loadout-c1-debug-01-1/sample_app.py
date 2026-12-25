"""Reproduces the hang: prints 'connected.' then blocks forever.

Usage: python sample_app.py [PORT]
Run server_stub.py in silent mode first to see the hang.
"""
import socket
import sys

HOST = "127.0.0.1"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 9500


def main():
    sock = socket.create_connection((HOST, PORT))  # no timeout
    print("connected.")  # TCP is up; this says nothing about the app protocol
    sock.sendall(b"HELLO client\n")
    reply = sock.recv(4096)  # blocks forever if the peer never answers
    print("handshake reply:", reply.decode().strip())
    sock.close()


if __name__ == "__main__":
    main()
