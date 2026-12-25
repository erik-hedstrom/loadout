# Blue-Green Deployments, Explained with a Small Web App

## 1. The core idea

A blue-green deployment keeps **two identical production environments**:

- **Blue** and **Green** are both full copies of the production setup (same servers, same config, same kind of capacity).
- Only one of them is **live** at any time. It receives all user traffic.
- The other one is **idle**. You deploy the new version there, test it, and then switch traffic over to it.

The key point: you never overwrite the version users are running. You build the new version beside it, then change which one users reach.

## 2. The example

Imagine a small online bookshop, `bookshop-web`:

- A web application (Python, Node, whatever; the language doesn't matter).
- Two app servers per environment.
- One **database** (PostgreSQL in this example) that both environments share.
- A **load balancer** (also called the router) in front. It is the only thing users talk to. It forwards each request to whichever environment it is currently pointed at.

```
                 users
                   |
            [ load balancer ]  <-- the "switch"
              /            \
             /              \
  BLUE  (v1.4, LIVE)     GREEN (v1.5, idle)
  2 app servers          2 app servers
             \              /
              \            /
            [ shared database ]
```

Right now, the load balancer points at Blue. Blue runs version 1.4, and users see it.

## 3. The deployment sequence

### Step 1: Start state
- Load balancer → Blue (v1.4). Users are on v1.4.
- Green is either empty or running v1.3 (the last release, now idle).

### Step 2: Deploy the new version to the idle environment
- Install v1.5 on Green's servers.
- Apply any database migrations (see section 6, these must be compatible with v1.4).
- Start the app on Green.
- **Nothing changes for users.** The load balancer still sends all traffic to Blue.

### Step 3: Test Green
Test Green through a private address that users never see, for example `green.internal.bookshop.example`:

- **Health checks:** does the app start and respond on its health endpoint?
- **Smoke tests:** can you log in, search books, add to cart, and check out (using a test account)?
- **Integration checks:** can Green reach the database, payment provider sandbox, email service, etc.?
- **Optional:** replay a sample of real traffic or run a load test at production-like volume.

If any test fails, you stop. Blue is still serving users, so the failure is invisible to them. You fix the problem, redeploy to Green, and test again.

### Step 4: Switch traffic
- Change the load balancer target from Blue to Green.
- This is usually a single configuration change (or swapping a target group). It takes seconds.
- New requests now go to v1.5.

### Step 5: Watch and confirm
- Monitor error rates, response times, and key business metrics (checkouts per minute, for example) for a fixed period, say 30 minutes.
- If everything looks normal, the release is done.
- **Do not decommission Blue yet.** It is still running v1.4 and is your rollback target.

### Step 6: Cleanup (later)
- After the confidence window (for example, a day or a week), Blue becomes the idle environment.
- The next release goes to Blue, and the roles alternate.

## 4. Rollback

If problems show up after the switch, rollback is the same action in reverse:

1. Change the load balancer target from Green back to Blue.
2. Blue is still running v1.4, untouched. Users are back on the old version within seconds.

This is the main reason blue-green is popular. Rollback does not require reinstalling or rebuilding anything. You are only moving the pointer back.

## 5. Why this reduces downtime

Traditional in-place deployment looks like this: stop the app, copy new files, restart. Users get errors or a maintenance page during that window, and if the new version is broken, you have to fix it while the site is down or roll back by reinstalling the old version.

Blue-green changes the shape of the work:

- The slow, risky part (installing and starting the new version) happens **while users are still on the old version**.
- The user-visible part is a single routing change, which is fast.
- The old version is never touched, so rollback is fast and reliable.

Downtime is not always zero. Requests in flight at the moment of the switch can still fail, and sessions can be affected (section 7). But the window is measured in seconds and is usually invisible.

## 6. Cost

**Infrastructure:**
- You pay for a second full environment. In the example, that is 2 extra app servers, plus their storage, networking, and monitoring.
- For a release, you need enough capacity in the idle environment to carry 100% of peak traffic. You can scale the idle environment down between releases, but then it has to scale up before the switch, which adds time and risk.
- Practically, many teams run at roughly double capacity during the deploy window and then scale back down.

**Process:**
- You need automation: scripted deploys, automated tests, and a scripted switch. Doing it by hand is slow and error-prone.
- Your load balancer and DNS setup must support switching cleanly.

**Database:**
- The database is usually **not** duplicated (it holds the live data). This is the source of most of the complexity below.

## 7. Complications: database changes

Both Blue and Green talk to the **same database**. During the switch, and for the whole rollback window, both versions may read and write it. This means:

**Rule 1: Every migration must be compatible with the old version still running.**
Blue (v1.4) is live when you apply v1.5's migrations (step 2). If a migration breaks v1.4, users will see errors before you have even switched.

**Rule 2: Use expand-and-contract for changes.**
Example: you want to rename the column `full_name` to `display_name`. Do it in three releases:

| Release | Database change | Code change |
|---|---|---|
| v1.5 (expand) | Add `display_name`. Keep `full_name`. | Write to **both** columns. Read from `full_name`. |
| v1.6 | Backfill `display_name` from `full_name` for old rows. | Read from `display_name`. |
| v1.7 (contract) | Drop `full_name`. | Remove old references. |

At every point, the code that is running can work with the schema that exists.

**Rule 3: Do not drop or change things until the rollback window has passed.**
If v1.5 dropped `full_name`, rolling back to v1.4 would fail, because v1.4 still expects that column. Destructive changes belong in a later release, once you're confident you won't roll back.

**Rule 4: Rollback does not undo data.**
If v1.5 wrote new rows in a new format, rolling back to v1.4 leaves those rows in place. v1.4 must be able to read and handle them.

## 8. Complications: in-flight requests and state

**In-flight requests.** When the load balancer switches, requests already being processed by Blue may still be running. Common approach:

- Stop sending **new** requests to Blue immediately.
- Let existing requests finish, with a **drain timeout** (for example, 30 seconds). This is called connection draining or graceful shutdown.
- Long-running operations (large uploads, report generation, WebSocket connections) may be cut off or may need special handling.

**Sessions and logged-in users.** If Blue keeps the login session in its own memory, switching to Green logs everyone out. Fix: store sessions in a shared place (the database, Redis, or a signed cookie) that both versions can read.

**Multi-step flows across versions.** A user might start checkout on Blue, load the page, and submit the form on Green after the switch. Green must accept what Blue produced. Keep request and response formats compatible across the switch.

**Background jobs and queues.** Workers running old code may pick up jobs created by new code, or the reverse. Either make job formats compatible, or pause and drain workers during the switch.

**Cached assets.** Browsers may hold old JavaScript that calls APIs in a changed format. Use versioned asset filenames, and keep APIs backward compatible.

## 9. What must be true for rollback to work

Rollback is only safe if all of the following hold:

1. **Blue still exists, is healthy, and runs v1.4 unchanged.** Do not tear it down or redeploy into it until the rollback window closes.
2. **The switch is one step and has been rehearsed.** Know exactly how to point the load balancer back, and test it before you need it.
3. **The database schema is compatible with the old version.** Only backward-compatible migrations went out with v1.5.
4. **Data written by the new version is readable by the old version.** No new-only required fields, no new enum values that the old code cannot parse.
5. **Shared state is compatible.** Sessions, caches, queues, uploaded files, and webhooks used by v1.4 must still work with what v1.5 produced.
6. **Configuration still matches.** Environment variables and secrets used by Blue have not been changed in a way that breaks it. Changes to shared config should also be backward compatible.
7. **There is a defined rollback window.** Decide how long Blue stays intact (for example, 24 hours). After that, rollback means redeploying, which is slower.
8. **Someone knows when to pull the trigger.** Define the metrics and thresholds (error rate above 1%, checkout failures doubling, and so on) that trigger rollback.

## 10. Summary sequence

```
1. Blue (v1.4) is live. Green is idle.
2. Deploy v1.5 to Green. Apply backward-compatible migrations.
3. Test Green via a private address (health, smoke, integration).
4. Switch the load balancer: Blue -> Green. Drain old connections.
5. Watch metrics for the confidence window.
6. If healthy: keep Blue intact until the rollback window closes, then reuse it for the next release.
   If unhealthy: switch the load balancer back: Green -> Blue.
```

## 11. Quick mental model

- **Two environments, one pointer.** Blue and Green are the same shape; the load balancer decides which one users see.
- **Deploy where users are not.** All the risky work happens on the idle side.
- **Rollback is moving the pointer back**, but only works if the old side is intact and the shared database and state still work with it.
- **The database is the hard part.** Keep every change backward compatible, and delay destructive changes until the release is proven.
