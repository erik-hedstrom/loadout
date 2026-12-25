# Hang after "connected": diagnosis guide

No script was attached, so `sample_client.py` / `sample_server.py` stand in for
your code. Once you send the real excerpt, the same steps apply to it.

**Status:** these files were written but not executed. Bash is disabled in
this session, so `verify.py` has not been run. Run it yourself to confirm.

## 1. What I need from you

1. **The excerpt:** 20–40 lines around `print("connected")`, including the
   line that creates the connection and the next blocking call after it.
   Include imports and the function signature.
2. **How you run it:** the exact command (`py script.py`, `python -m ...`,
   an IDE run button, a service), Python version (`py --version`), and whether
   stdout is piped or redirected.
3. **Consistency:** does it hang every time, or only sometimes? Does it
   happen on a first run and not on a second? How long do you wait before
   giving up?
4. **Peer:** what is on the other end (a server you control, a vendor API,
   a device, a VPN-routed host)? Can you see its logs?

Important: `connected` only proves that the TCP connect returned, or that the
client object was created, depending on the library. It does not prove the
protocol handshake finished. Your hang is probably after that point, so treat
the next blocking call as the suspect until the traces say otherwise.

## 2. Hypotheses

| # | Hypothesis | Looks like | Smallest confirming check |
|---|---|---|---|
| H0 | **Buffering, not a hang.** Later output is held in stdout's buffer. | "connected" appears but nothing after it does, and the process is actually still making progress. | Add `flush=True` or run with `py -u`, then check whether later lines show up. |
| H1 | **Blocked read, no data coming.** The peer never sends the reply (or never closes). | Process is idle, CPU near 0%. Watchdog stack ends in `recv`/`read`/`readline`. | Watchdog dump (step 2) shows the same blocking frame twice. Then add `settimeout` and see if it raises. |
| H2 | **Blocked read, partial frame.** Data arrives, but there's no delimiter (`\n`), so the loop waits for more. | Same as H1, but the loop has data in its buffer. | Log each chunk (`recv` repr). If bytes arrive and the buffer stops growing with no `\n`, it's framing. |
| H3 | **Non-daemon thread keeps the process alive.** Main code finishes, but interpreter shutdown waits on a thread. | Everything prints, then nothing. Process won't exit. | Watchdog dump shows main thread in `threading._shutdown` / `join`, and another thread still running. |
| H4 | **Deadlock.** Two threads or a thread and a lock/queue wait on each other. | Idle CPU, stack shows `acquire`, `get()`, `join()`, `Condition.wait`. | Dump both threads. If each waits on something the other holds, it's a deadlock. |
| H5 | **Busy loop.** Code spins without blocking. | CPU at one core's worth, output stops. | Dump twice, 5 s apart. Same line both times → H1/H2/H4. Different lines → loop (H5). |
| H6 | **Hang before the message, misread.** The message comes from a wrapper or from another thread printing early. | "connected" is printed by something other than the code you think. | Put a log right before `connect()` and compare the order of messages. |

Most likely, given the wording: **H1 or H2**, with **H0** as a quick
thing to rule out first.

## 3. Diagnostic sequence

**Step 0. Rule out buffering (H0).** Run with `py -u` (unbuffered). If later
output appears, the "hang" was just the buffer, and the real point of stall
is earlier than you thought.

**Step 1. Add progress messages to stderr with flush.** Put one line before
each blocking call, like `log("sending HELLO")` / `log("waiting for reply")`.
The last line you see names the operation that never returned.

**Step 2. Watchdog stack dump (H1–H5).** Make the process dump all thread
stacks and exit after N seconds. `faulthandler` does this with no extra
installs.

```powershell
# PowerShell
$env:WATCHDOG_SECS = 5
py -u -X faulthandler sample_client.py
```

The real script needs this line near the top of `main()`:

```python
import faulthandler
faulthandler.dump_traceback_later(10, exit=True)
```

Read the dump from top to bottom. For the thread that matters, the top
`File` line is the blocking call. Its caller chain tells you where it came
from.

**Step 3. Same stack twice = blocked; changing stack = loop (H5).** Run the
dump at 10 s and again at 30 s. Same top frame → blocked. Different → spinning.

**Step 4. Make the blocking call raise (H1 vs H2).** Set a socket timeout:
`sock.settimeout(5)`. If you get `socket.timeout` / `TimeoutError` after 5 s,
it's I/O waiting (H1 or H2). Print the partial buffer in the handler. Data
but no `\n` → H2. Empty buffer → H1.

**Step 5. Check the peer.** Use the sample server in each mode:
- `py sample_server.py ok` → client should finish.
- `py sample_server.py partial` → reproduces H2.
- `py sample_server.py silent` → reproduces H1.

If your real client hangs against `ok` too, the problem is in your client, not
the peer. If it only hangs against the real peer, look at the peer's logs.

**Step 6. Non-daemon threads (H3).** If the dump shows the main thread
finished and a worker still alive, set `daemon=True` on the worker or join
it with a timeout and stop it explicitly.

Optional on Windows: `pip install py-spy`, then `py-spy dump --pid <PID>` from
another terminal gives the same stacks without editing code. It's a
third-party tool, so use it only if you're comfortable with that.

## 4. Likely fix (for the sample; yours will differ)

The bug in `sample_client.py` is the unbounded read in `recv_line`. It waits
for `\n` with no deadline, so a silent or partial peer blocks forever.

`client_fixed.py` changes three things:
1. **Deadlines on every blocking call.** `create_connection(..., timeout=)`
   for connect, `settimeout` before each `recv` with time left on a shared
   deadline.
2. **Bounded framing.** Reject replies over `MAX_LINE` bytes, and reject a
   closed connection before a newline is seen.
3. **Explicit failure exits.** Return 2 on connect failure and 1 on handshake
   failure, with messages that include what was received. The `with sock:`
   block closes the socket on every path.

The same pattern applies to your code: wrap the blocking call in a deadline,
check what it returned, and make every failure path exit nonzero.

## 5. Verification

Run from this folder:

```powershell
py verify.py
```

It runs each case with a 15 s hard limit, so a hang shows as a FAIL, not a
stuck terminal:

| Case | Expected |
|---|---|
| `client_fixed.py` vs `ok` | exit 0, "handshake complete" |
| `client_fixed.py` vs `partial` | exit 1, "handshake failed", under 10 s |
| `client_fixed.py` vs `silent` | exit 1, "handshake failed", under 10 s |
| `sample_client.py` vs `ok` | exit 0, "handshake complete" |
| `sample_client.py` vs `silent` + `WATCHDOG_SECS=5` | nonzero exit, stack dump containing `recv_line`, under 15 s |

For your real script, reproduce it with the peer, then confirm:
- the success path exits 0 and prints the success line;
- the failure path (peer silent) exits nonzero within your timeout;
- the timeout you set is longer than the peer's normal response time
  (measure a few good runs first).
