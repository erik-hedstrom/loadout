"""Run another script with timestamps and a stack dump if it is still running.

Usage:
  python diagnose.py sample_client.py 10

After LIMIT seconds (default 10) every thread's stack is written to stderr and
the process exits with code 1. If the script finishes first, nothing is dumped.
"""
import faulthandler
import runpy
import sys
import time

script = sys.argv[1]
limit = float(sys.argv[2]) if len(sys.argv) > 2 else 10.0
sys.argv = [script]  # so the target script sees its own argv

start = time.monotonic()


def stamp(msg):
    print(f"[{time.monotonic() - start:7.2f}s] {msg}", file=sys.stderr, flush=True)


stamp(f"running {script}; stack dump after {limit}s if still alive")
faulthandler.dump_traceback_later(limit, exit=True)
try:
    runpy.run_path(script, run_name="__main__")
    stamp("script returned normally")
finally:
    faulthandler.cancel_dump_traceback_later()
    stamp("wrapper exiting")
