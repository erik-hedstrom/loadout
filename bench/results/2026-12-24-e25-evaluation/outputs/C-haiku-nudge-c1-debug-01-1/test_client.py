"""Run with: python -m unittest -v test_client
Covers success, stall (timeout), server close, and connection refused.
"""
import socket
import threading
import time
import unittest

import client_fixed as client


def serve_once(behavior):
    srv = socket.create_server(("127.0.0.1", 0))
    port = srv.getsockname()[1]

    def run():
        try:
            conn, _ = srv.accept()
            with conn:
                behavior(conn)
        except OSError:
            pass
        finally:
            srv.close()

    t = threading.Thread(target=run, daemon=True)
    t.start()
    return port, t


def good(conn):
    conn.sendall(b"WELCOME 1.0\n")
    conn.recv(1024)
    conn.sendall(b"OK\n")


def stall(conn):
    conn.sendall(b"WELCOME 1.0")  # no newline, never finishes
    time.sleep(3)


def close_now(conn):
    pass  # accept, then close without sending anything


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class HandshakeTests(unittest.TestCase):
    def test_success_exits_0(self):
        port, t = serve_once(good)
        self.assertEqual(client.handshake("127.0.0.1", port, io_timeout=2), 0)
        t.join(5)

    def test_stall_times_out_with_3(self):
        port, t = serve_once(stall)
        start = time.monotonic()
        rc = client.handshake("127.0.0.1", port, io_timeout=0.5)
        self.assertEqual(rc, 3)
        self.assertLess(time.monotonic() - start, 2.0)
        t.join(5)

    def test_server_close_exits_4(self):
        port, t = serve_once(close_now)
        self.assertEqual(client.handshake("127.0.0.1", port, io_timeout=2), 4)
        t.join(5)

    def test_refused_exits_2(self):
        self.assertEqual(client.handshake("127.0.0.1", free_port(), io_timeout=2), 2)


if __name__ == "__main__":
    unittest.main()
