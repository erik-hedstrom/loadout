# Diagnosing a script that hangs after printing "connected."

No script was attached, so `sample_client.py` stands in for yours. It has the
same shape: it prints `connected.` after TCP connects, then blocks on a read.
The method below applies to your code by swapping in the real call and
message names.

I could not execute anything in this environment (no shell tool), so the
commands below are untested here. Run them and compare with the expected output.

## Files

| File | Purpose |
|---|---|
| `sample_client.py` | Stand-in for your script. Has the bug. |
| `fake_server.py` | Reproduces the hang (`stall`) or a healthy peer (`ok`). |
| `diagnose.py` | Runs any script with timestamps and dumps all thread stacks after N seconds. |
| `client_fixed.py` | Fixed client: timeouts, bounded reads, EOF handling, exit codes. |
| `test_client.py` | Unit tests for success, stall, server close, and refused connection. |

## Step 0: Reproduce

Terminal 1: `python fake_server.py stall`
Terminal 2: `python -u sample_client.py`

Expected: `connected.` prints, then nothing. The client never prints `banner:`.

Use `-u` (or `flush=True`) for every run. Without it, output can sit in a buffer,
and a script that is still making progress looks hung.

## Step 1: Locate the blocking call from the output

The last line printed tells you the code is past that point. The next I/O
statement is the suspect. Here that is `read_line(sock)` before `banner:` prints.

If you cannot tell which line is last, add a print before and after each I/O call.
Use `time.monotonic()` deltas if you need to know how long each one took.

## Step 2: Get a stack dump

Terminal 2: `python diagnose.py sample_client.py 10`

After 10 seconds you should see something like:

```
  File ".../sample_client.py", line 21 in read_line
  File ".../sample_client.py", line 30 in main
```

Interpret the top frame:

- **Socket call (`recv`, `accept`, `connect`, `sendall`)**: waiting on I/O for the
  peer. The question moves to what the peer sends or does.
- **Python code with no I/O frame, CPU near 100%**: a loop that never exits.
- **`acquire`, `Queue.get`, `Thread.join`, `Event.wait`**: waiting on another thread.
  The dump shows every thread, so find the one holding the lock or that should set the event.

## Step 3: Separate I/O wait, loop, and deadlock with evidence

Check these while the script is hung (Task Manager → Details → `python.exe` CPU
column, and PowerShell):

```
netstat -ano | findstr 9009
```

| Observation | Points to |
|---|---|
| TCP state `ESTABLISHED` on both ends, CPU ~0%, `recv` in stack | Protocol-level wait: peer never sends the expected bytes (this bug). |
| CPU ~100%, same Python frame, no socket frame | Busy loop (flag never set, `read` returning `b""` without a break). |
| CPU ~0%, `acquire`/`join`/`get` in stack | Deadlock or missing signal between threads. |
| Stack changes between two dumps (`repeat=True`) | Not hung; slow or looping through work. |

Note: `connected.` means TCP is up. It does not mean the protocol handshake finished.
A connection can be established and still unusable.

## Hypotheses, ranked by likelihood here

| # | Hypothesis | Smallest check that would confirm or reject it |
|---|---|---|
| H0 | Not a hang: buffered output | Re-run with `python -u`. If output resumes, the cause was buffering. |
| H1 | Blocking read with no timeout, waiting for a delimiter the server never sends (framing mismatch) | Print `repr(buf)` before the read loop; if it is `b"WELCOME 1.0"` with no `\n`, confirmed. Also `fake_server.py ok` should complete. |
| H2 | Both sides waiting (server waits for client to speak first) | Check the server log/stack. Under `stall` the server sleeps; in a real server, look at whether it reads before writing. |
| H3 | Busy loop in the read path (e.g., `recv` returns `b""` and the loop does not check for it) | CPU at 100% plus the same frame across two dumps. |
| H4 | Thread deadlock | Dump shows all threads; a lock or `join` is the top frame in the main thread. |
| H5 | Stuck before `connected.` (DNS, connect) | Ruled out for your report, since `connected.` printed. If it had not, the stack would show `create_connection`. |

H1 is the most likely given the symptom. Confirm it with the `repr(buf)` check and
the `ok` vs `stall` comparison, which together rule out the others.

## Step 4: Fix

`client_fixed.py` changes three things:

1. **Deadline on every socket operation.** `settimeout()` after connect, so `recv`
   raises instead of blocking forever.
2. **Bounded read with EOF handling.** `MAX_LINE` caps buffer growth, and an empty
   `recv` raises instead of looping.
3. **Explicit exit codes.** 0 success, 2 connect failed, 3 timeout, 4 protocol/EOF error.

Still open for your real protocol: bytes after the first newline are dropped in
`read_line`. Keep them in a buffer if the server pipelines messages.

## Step 5: Verify

Automated:

```
python -m unittest -v test_client
```

Expected: 4 tests pass in about 3–4 seconds (the stall test waits for the fake server).

Manual, for completion and failure handling:

```
python fake_server.py ok     # terminal 1
python client_fixed.py       # terminal 2
echo $?                      # expect 0, prints "handshake complete."

python fake_server.py stall  # terminal 1
python client_fixed.py       # terminal 2
echo $?                      # expect 3 after ~5s, "handshake timed out"

# nothing listening:
python client_fixed.py; echo $?   # expect 2
```

On PowerShell, use `$LASTEXITCODE` in place of `echo $?`.

## What I need from you to confirm this on your real script

1. The 10–20 lines around the `connected.` print, including the next socket call.
2. How you run it (command line, IDE, from another script) and which Python version.
3. Whether it hangs every time or sometimes. Intermittent hangs suggest a race
   (H4) or a server that sometimes sends the delimiter; consistent hangs suggest H1.
4. What the server or peer is (your own service, a vendor API, a local app), if you can say.
