# Diagnosing "hangs after printing 'connected.'"

## Status of this kit

I did not have your script, so this folder reproduces the pattern: a client prints `connected.` after the TCP connect, then blocks on a read that never completes. **Bash was disabled in this session, so none of these files have been run.** I checked them by reading only. Run the steps below to confirm.

## What I need from you

1. **The smallest excerpt**: the line that prints `connected.`, plus the next 5–10 lines (whatever socket, HTTP, database, or library call comes after it). Also the import lines, if it's a library call.
2. **How you run it**: exact command, Python version, whether it's in a venv, and whether a proxy or VPN is on (`HTTP_PROXY`/`HTTPS_PROXY` set, or a VPN client running).
3. **Consistency**: does it hang every time, sometimes, or only after a certain input? Does it hang against a different host or port?

"Connected" only means the TCP connection succeeded. It says nothing about whether the peer will talk the application protocol, so the next operation is where to look.

## Reproduce (the feedback loop)

```
python server_stub.py 9500 silent     # terminal 1: peer accepts TCP, never answers
python sample_app.py 9500             # terminal 2: prints "connected." and hangs
```

Expected: `connected.` then nothing. Stop with Ctrl+C.

## Localize without guessing

```
set DUMP_AFTER=5 & set RECV_TIMEOUT=10 & python diagnose_probe.py 9500
```

(PowerShell: `$env:DUMP_AFTER=5; $env:RECV_TIMEOUT=10; python diagnose_probe.py 9500`)

Expected output, roughly:

```
[DEBUG-a4f2]   0.00Xs connect start
[DEBUG-a4f2]   0.00Xs TCP connect done
connected.
[DEBUG-a4f2]   0.00Xs send hello
[DEBUG-a4f2]   0.00Xs recv start (timeout=10.0s)
Thread 0x... (most recent call first):
  File ".../diagnose_probe.py", line NN in main     <- the blocked line
[DEBUG-a4f2]  10.00Xs TIMEOUT: no handshake reply -> peer accepted TCP but is silent
```

The stack dump names the exact blocked line. Use it to find the operation after `connected.` in your code.

## Hypotheses, ranked

Each one states what you should see if it's the cause.

1. **Blocked reading a reply the peer never sends (most likely).** If true, the stack dump shows a `recv`/`readline`/`read` line, CPU is near 0%, and adding `settimeout(5)` turns the hang into a `TimeoutError`. Smallest check: `diagnose_probe.py`. Also check the peer side: is it actually responding?
2. **Protocol deadlock: both sides wait for the other to speak first.** The client waits for a greeting, and the server waits for the client's first message (or the reverse). If true, the peer log shows it waiting in a read, and changing which side sends first makes it proceed. Smallest check: have the peer log every byte it receives.
3. **A proxy or VPN accepts the TCP connection and then holds it open.** If true, `connected.` prints immediately but the read never returns. Connecting to a known-good host with the same code succeeds, and clearing `HTTP_PROXY`/`HTTPS_PROXY` changes behavior. Smallest check: run the probe with proxy variables unset.
4. **A busy loop, not I/O.** If true, the stack dump shows the same loop line on each dump, CPU stays near 100% for the python process (Task Manager, or `Get-Process python`), and nothing else is printed. Smallest check: two stack dumps a few seconds apart; if the top frame changes or the loop condition is observably never met, it's a loop.
5. **A thread deadlock.** If true, the dump shows several threads all in `lock.acquire`, `Thread.join`, or `Queue.get`, with CPU near 0%. Smallest check: the same dump; the blocked threads wait on each other.
6. **Buffering makes it look stuck when it isn't.** `print` without `flush=True` into a pipe can hold output back, so the real last step is invisible. If true, `PYTHONUNBUFFERED=1` or `flush=True` reveals a later line. Smallest check: `python -u sample_app.py` with output to a console.

**Distinguishing rules from the evidence:**

| Evidence | Meaning |
|---|---|
| Stack in a socket read, CPU ≈ 0% | I/O wait (hypotheses 1–3) |
| Stack in a loop line, CPU high | busy loop (4) |
| Every thread in lock/join/get, CPU ≈ 0% | deadlock (5) |
| Later output appears after `flush` or `-u` | buffering, not a hang (6) |

## Fix

Bounded waits, explicit failure, and a real success check. See `fixed_app.py`:

- `create_connection(..., timeout=)` bounds the connect.
- `settimeout(io_timeout)` bounds every send/recv.
- Read until the newline with a loop, since `recv()` can return partial data.
- A timeout, early close, or unexpected reply each raise a distinct error with a distinct exit code.
- `connected.` is progress output only. Success means the handshake reply was validated.

Note: `io_timeout` applies per call, not to the whole handshake. If you need an overall deadline, track `time.monotonic()` across reads.

If your real code is in a different library (requests, a database driver, paramiko, etc.), the same rule applies: find its timeout parameter and set it. The stack dump will show which call blocks.

## Verify

```
python check_fixed.py
```

Expected: four `PASS` lines and `4/4 passed`, exit code 0. The cases:

- healthy peer completes with `READY`
- silent peer raises exit code 2 after about 2 seconds
- nothing listening raises exit code 1
- wrong reply raises exit code 4

Also confirm: `python sample_app.py 9500` against a silent stub is the hang you reproduced, and `python fixed_app.py 9500` against the silent stub exits with code 2 within about 10 seconds.

## Cleanup

- Delete `diagnose_probe.py` (throwaway) and remove any `[DEBUG-a4f2]` lines from your real code.
- Stop any leftover stub process (`server_stub.py`).
- In your commit message, state which hypothesis was correct and what the evidence was.
