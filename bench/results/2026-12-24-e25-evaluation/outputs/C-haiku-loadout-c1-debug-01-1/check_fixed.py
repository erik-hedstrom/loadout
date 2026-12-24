"""Checks completion and failure handling for fixed_app.handshake.

Run from this folder: python check_fixed.py
Exit 0 if every case passes, 1 otherwise.
"""
import os
import socket
import subprocess
import sys
import time

import fixed_app

HERE = os.path.dirname(os.path.abspath(__file__))
results = []


def report(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {detail}")


def start_stub(port, mode):
    p = subprocess.Popen(
        [sys.executable, os.path.join(HERE, "server_stub.py"), str(port), mode],
        stdout=subprocess.PIPE, text=True,
    )
    p.stdout.readline()  # stub prints once it is listening
    return p


def stop(p):
    p.kill()
    p.wait()
    p.stdout.close()


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def expect_error(code, port, **kwargs):
    t = time.monotonic()
    try:
        fixed_app.handshake("127.0.0.1", port, **kwargs)
        return False, "no exception raised", 0
    except fixed_app.HandshakeError as exc:
        elapsed = time.monotonic() - t
        return exc.code == code, f"code={exc.code} ({exc})", elapsed


def main():
    # 1. Healthy peer completes.
    p = start_stub(9601, "greet")
    try:
        reply = fixed_app.handshake("127.0.0.1", 9601, io_timeout=5)
        report("healthy peer completes", reply == "READY", f"reply={reply!r}")
    finally:
        stop(p)

    # 2. Stalled peer fails within the timeout instead of hanging.
    p = start_stub(9602, "silent")
    try:
        ok, detail, elapsed = expect_error(fixed_app.EXIT_TIMEOUT, port=9602, io_timeout=2)
        report("silent peer times out", ok and 1.5 <= elapsed <= 4.0,
               f"{detail} after {elapsed:.2f}s")
    finally:
        stop(p)

    # 3. Nothing listening -> connect error.
    port = free_port()
    ok, detail, _ = expect_error(fixed_app.EXIT_CONNECT, port=port, connect_timeout=2)
    report("refused connection reported", ok, detail)

    # 4. Wrong reply -> bad-reply error.
    p = start_stub(9603, "garbage")
    try:
        ok, detail, _ = expect_error(fixed_app.EXIT_BAD_REPLY, port=9603, io_timeout=5)
        report("unexpected reply rejected", ok, detail)
    finally:
        stop(p)

    failed = results.count(False)
    print(f"\n{len(results) - failed}/{len(results)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
