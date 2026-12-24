# Blue-Green Deployments, Explained With a Small Web App

## 1. The core idea

A blue-green deployment keeps **two identical production environments**:

- **Blue**: the environment currently serving live users.
- **Green**: an idle environment where the next version is deployed and tested.

Users only ever talk to one of them at a time. A deployment means putting the new version on the idle environment, checking it, and then **moving live traffic** to it with a routing change. If something goes wrong, you move traffic back.

The key point: the switch is a change to *where traffic goes*, not a change to the application itself. Nothing is shut down and rebuilt while users are waiting.

## 2. The example app

Imagine a small web shop called **Shop-lite**:

- A web server (Node, Python, whatever) that renders pages and handles a checkout API.
- A PostgreSQL database holding products, users, and orders.
- A **router** (a load balancer or reverse proxy such as nginx, or a cloud load balancer) in front. Every request from a browser goes to the router first. The router forwards it to whichever environment is currently "live".

Today the setup looks like this:

```
                 users' browsers
                        |
                        v
                +---------------+
                |    Router     |  <-- "live" pointer: set to BLUE
                +---------------+
                   |         ..........
                   v                   :  (idle, no user traffic)
          +----------------+           v
          |  BLUE  (live)  |    +----------------+
          |  app v1.4      |    |  GREEN (idle)  |
          |  port 8080     |    |  app v1.4      |
          +----------------+    +----------------+
                   \                  /
                    \                /
                     v              v
                  +----------------------+
                  |   Shared database    |
                  |   (PostgreSQL)       |
                  +----------------------+
```

Two things to notice:

1. **Blue and green are the same shape.** Same servers, same configuration, same size. Only the code version differs.
2. **Both environments share one database.** This is the most important complication, covered in section 6.

## 3. The deployment, step by step

Goal: release v1.5 (a new "wishlist" feature) with no visible downtime.

### Step 0: Starting state

| Item | Value |
|---|---|
| Live environment | Blue, running v1.4 |
| Idle environment | Green, running v1.4 (or stopped/scaled down) |
| Router target | Blue |
| Users | All traffic goes to blue |

### Step 1: Deploy the new version to the idle environment

Deploy v1.5 to **green**. Blue is untouched. Users are still on v1.4 and notice nothing.

If green is scaled down, scale it up to full capacity first so it can take the whole load later.

### Step 2: Test green before any user sees it

Green is reachable only through a private address, for example `green.internal.shoplite.example`, not the public one. Tests run against it:

- **Health check**: `GET /health` returns `200 OK` and reports the version `1.5`.
- **Smoke tests**: automated checks that the main paths work (browse products, add to cart, checkout in a test mode, wishlist add/remove).
- **Manual checks**: a tester or the team clicks through the new feature on green.
- **Warm-up**: load a few hundred requests so caches and database connection pools are filled. A cold environment can be slow on its first real requests.
- **Read-only checks against shared data**: confirm v1.5 can read the current database correctly (see section 6).

If any check fails, stop. Blue keeps serving users. You fix the problem, redeploy to green, and test again. The failed attempt cost users nothing.

### Step 3: Switch traffic to green

Change the router's target from blue to green. In practice this is one configuration change:

```
# router config (illustrative, not a real file)
upstream live_backend {
    server green.internal:8080;    # was: blue.internal:8080
}
```

After the change:

- New requests from browsers go to green (v1.5).
- Requests already in progress on blue are allowed to finish (this is called **connection draining**, covered in section 7).
- Blue is still running v1.4 and is still reachable on its private address.

The switch usually takes seconds. Users see the new version on their next page load.

### Step 4: Watch it

Keep blue running and on standby. Watch green's:

- Error rate (HTTP 5xx), latency, and checkout success rate.
- Logs and alerts.
- Business signals, such as orders per minute compared to the same time last week.

Give it a fixed observation window, for example 30 to 60 minutes.

### Step 5: Finish or keep standby

- If green looks healthy after the window, you can scale blue down to save money, or leave it as the standby.
- Blue now becomes the **idle** environment. The next release (v1.6) goes to blue, and the roles alternate. That is why it's called "blue-green" and not "blue-to-green once."

### Deployment timeline summary

| Phase | Blue | Green | Router points to | Users affected? |
|---|---|---|---|---|
| 0. Start | v1.4, live | v1.4, idle | Blue | No |
| 1. Deploy | v1.4, live | v1.5, idle | Blue | No |
| 2. Test | v1.4, live | v1.5, tested privately | Blue | No |
| 3. Switch | v1.4, standby | v1.5, live | Green | Only new requests get v1.5 |
| 4. Watch | v1.4, standby | v1.5, live | Green | No, unless bugs appear |
| 5. Finish | v1.4, idle or scaled down | v1.5, live | Green | No |

## 4. Why this reduces downtime

Traditional ("in-place") deployment: stop the app, copy the new code over, start it again. There is a window, often seconds to minutes, when nothing answers, and if the new version fails to start, the site is down until someone fixes it.

Blue-green changes two things:

1. **The new version starts and is tested while the old one still serves everyone.** Startup problems and most bugs surface on green, not in front of users.
2. **The user-facing change is a routing switch**, which is quick and does not involve stopping an application.

So the realistic downtime is close to zero: the only moment of change is the router switch, and both versions were already running at that point.

It does not remove *all* risk. A bug that only shows up under real traffic will still reach users on green. That is why step 4 (watching) matters and why rollback must be ready.

## 5. Cost

The main cost is **double infrastructure** for the duration of a deployment:

- You need enough capacity for two full environments at once. If Shop-lite needs 4 servers at peak, you pay for 8 during the switch window.
- If you keep blue fully running as a standby, you pay for it all the time. Many teams scale the standby down to a minimum and scale it up on demand, which saves money but makes rollback slower (see section 8).
- There is extra setup: a router that can switch targets, two sets of configuration, monitoring for both, and a deployment pipeline that knows which side is live.

Cheaper variants exist, such as a "rolling" deployment (replace servers a few at a time) or a "canary" deployment (send 1% of traffic to the new version first). They use less extra capacity but make rollback and mixed-version periods more complicated.

## 6. Complication: database changes

This is where blue-green gets hard. Blue and green both read and write the **same database**, and during the switch, **both versions may be running at once**. If v1.5 changes the database in a way v1.4 cannot handle, rollback breaks.

### The rule

**The database must work with both the old and the new version at the same time.** Shape every schema change so that:

- The old version (blue) keeps working after the new version (green) has run its migration.
- The new version (green) keeps working before the old version is removed.

### The standard technique: expand, migrate, contract

Example: v1.5 renames the column `users.name` to `users.display_name`. A naive rename breaks v1.4 instantly, because blue still queries `name`.

Safe sequence, spread over several releases:

1. **Expand (release v1.5)**: add the new column `display_name`. Keep `name`. The app writes to **both** columns. The app reads from `name` (so blue still works).
2. **Backfill**: copy existing values from `name` into `display_name` for all old rows, in batches.
3. **Switch reads (release v1.6)**: the app reads from `display_name`, still writes to both. Blue is retired by now, so this is safe.
4. **Contract (release v1.7)**: stop writing to `name`, then drop it.

The point: each step is safe to roll back to the step before it. Anything that deletes or renames a column in the same release as the code change is a **one-way door**. You cannot roll back past it.

### Things that make rollback impossible

- Dropping or renaming a column the old version still uses.
- A data migration that rewrites values in a way the old version cannot parse.
- New version writes data in a new format (for example, a new JSON shape) that the old version crashes on.
- Data deleted by the new version that cannot be recovered.

If you must do one of these, treat the release as **forward-only**: the rollback plan becomes "fix forward," not "flip the router."

## 7. Complication: in-flight requests and state

### In-flight requests

A user submitting checkout when the switch happens is a real case. Options:

- **Connection draining** (usually the default on good routers): the router stops sending *new* requests to blue, but lets requests already running on blue finish. Set a drain timeout, for example 30 seconds, after which remaining connections are closed.
- **Long-running work**: file uploads, reports, and WebSockets can outlast a short drain window. Either allow a longer drain, or design them to resume or retry.
- **Non-idempotent actions**: if a checkout request is retried after a timeout, the customer could be charged twice. Use idempotency keys so a retried request is recognised and not processed twice. This matters more in blue-green because retries may land on the other version.

### Sessions and login state

- If a user's login session lives in **memory on blue**, switching to green logs them out. Store sessions in a shared place (a database table or a Redis cache) that both versions can read.
- Cookies and tokens issued by v1.5 must still be accepted by v1.4 if rollback is possible.

### Background jobs and queues

- If both environments run workers that pull from the same queue, they may process the same job twice or with different logic. Decide which environment runs the workers during the switch, or make jobs idempotent.
- Messages placed on a queue by v1.5 must be readable by v1.4 if you roll back with messages still queued.

### Caches

- Cache keys and cached formats must be compatible. A v1.5 cache entry that v1.4 cannot parse can cause errors after rollback. A common fix is to include the version in cache keys, or flush the cache as part of the switch.

## 8. How rollback works

Rollback is **the same operation as the switch, in reverse**:

1. Blue is still running v1.4 (it was on standby, not destroyed).
2. Change the router target from green back to blue.
3. New requests go to blue. Requests in flight on green drain.
4. Keep green running so you can investigate the failure, or scale it down.

Because blue was never stopped, this takes seconds. This is the main safety benefit of the approach.

### What must be true for rollback to work

Rollback is only safe if all of the following hold. Check them before every release.

1. **The old environment still exists and is healthy.** It must be running, or at least able to be scaled up quickly. If you scaled blue to zero, your rollback time is the time to start it, not seconds.
2. **The old version still works against the current database.** Every schema change in the release must be backward-compatible (section 6). Test this, don't assume it.
3. **Data written by the new version is readable by the old version.** This covers formats, JSON shapes, enum values, and queued messages.
4. **Sessions and tokens are shared or compatible.** Users must not be logged out, or locked out, by flipping back.
5. **Configuration and secrets for the old environment are still valid.** A rotated API key or a removed environment variable breaks blue even though its code is fine.
6. **The router switch is fast, tested, and has permission.** Whoever is on call can do it without a long approval chain, and someone has rehearsed it.
7. **You have a defined rollback trigger.** For example: checkout error rate above 2% for 5 minutes, or any data-corruption report. Without a trigger, teams argue during an incident instead of acting.
8. **The release was not one-way.** No dropped columns, no irreversible data rewrites. If it was, rollback means "fix forward" and you must say so in advance.

If rule 2 or 3 fails, the router flip is not a rollback. It is a second deployment with a broken database.

## 9. Quick checklist

Before the switch:
- [ ] Green runs the new version at full capacity.
- [ ] Health and smoke tests pass on green via its private address.
- [ ] Caches and connection pools are warmed.
- [ ] Database migrations are backward-compatible with blue.
- [ ] Sessions and tokens work on both versions.
- [ ] Blue is still running and healthy.
- [ ] Rollback trigger and owner are agreed.

During the switch:
- [ ] Router target changed to green.
- [ ] Connection draining is on.
- [ ] Error rate, latency, and business metrics watched.

After the switch:
- [ ] Observation window completed.
- [ ] Blue kept as standby or scaled down, with a recorded rollback time.
- [ ] Next release's target identified (blue is the idle one now).

## 10. Glossary

- **Environment**: a complete, separate copy of the app and its supporting servers.
- **Router / load balancer**: the front door that forwards each request to a server or environment.
- **Live / idle**: which environment is currently taking user traffic versus waiting.
- **Connection draining**: letting in-progress requests finish before an old server stops.
- **Idempotent**: safe to run twice with the same result (for example, a payment that cannot charge twice).
- **Expand / contract**: a way to change a database in small steps, where each step works with the previous version.
- **Forward-only**: a change that cannot be undone by switching back, so the fix must go forward.
