"""Runs sample_server.py in each mode against a client and checks the outcome.

Usage: py verify.py
Each case has a hard wall-clock limit, so a hang shows up as a failure
instead of blocking this script.
"""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable
HARD_LIMIT = 15  # seconds; anything slower counts as a hang


def run_case(mode, script, extra_env=None):
    server = subprocess.Popen(
        [PY, os.path.join(HERE, "sample_server.py"), mode],
        cwd=HERE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(0.7)  # give the server time to bind
    env = {**os.environ, **(extra_env or {})}
    start = time.monotonic()
    try:
        cli = subprocess.run(
            [PY, "-u", os.path.join(HERE, script)],
            cwd=HERE, env=env, capture_output=True, text=True, timeout=HARD_LIMIT,
        )
        out, code = cli.stdout + cli.stderr, cli.returncode
    except subprocess.TimeoutExpired:
        out, code = "<killed by verify.py: hard limit exceeded>", None
    finally:
        server.kill()
        server.wait()
    return code, out, time.monotonic() - start


def show_tail(out):
    print("    output (last lines):")
    for line in out.splitlines()[-15:]:
        print("      " + line)


def check_exact(name, result, want_code, want_text, max_secs=HARD_LIMIT):
    """Clean exit: exact exit code, expected text, and finished in time."""
    code, out, secs = result
    ok = code == want_code and want_text in out and secs < max_secs
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: exit={code} time={secs:.1f}s")
    if not ok:
        print(f"    wanted exit={want_code}, text={want_text!r}, under {max_secs}s")
        show_tail(out)
    return ok


def check_watchdog(name, result):
    """Original client hung: watchdog must fire, exit nonzero, and dump recv_line."""
    code, out, secs = result
    ok = code not in (0, None) and "recv_line" in out and secs < HARD_LIMIT
    print(f"[{'PASS' if ok else 'FAIL'}] {name}: exit={code} time={secs:.1f}s")
    if not ok:
        show_tail(out)
    return ok


def main():
    results = [
        # Fixed client: success and both failure modes must exit cleanly and fast.
        check_exact("fixed/ok", run_case("ok", "client_fixed.py"),
                    0, "handshake complete"),
        check_exact("fixed/partial", run_case("partial", "client_fixed.py"),
                    1, "handshake failed", max_secs=10),
        check_exact("fixed/silent", run_case("silent", "client_fixed.py"),
                    1, "handshake failed", max_secs=10),
        # Original client: ok mode must work; silent mode must be caught by the
        # watchdog, and the dump must point at recv_line (the blocking read).
        check_exact("original/ok", run_case("ok", "sample_client.py"),
                    0, "handshake complete"),
        check_watchdog("original/silent (watchdog dump)",
                       run_case("silent", "sample_client.py", {"WATCHDOG_SECS": "5"})),
    ]
    print(f"\n{sum(results)}/{len(results)} checks passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
