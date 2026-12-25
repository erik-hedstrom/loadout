# Blue-Green Deployments: A Worked Example

This guide explains blue-green deployments using one small web application. It assumes you already know what deploying means and want to understand this specific pattern.

---

## 1. The idea in one paragraph

You run **two identical copies** of your production environment. One copy, called **blue**, serves all live user traffic. The other, called **green**, is idle. To release a new version, you deploy it to the idle environment, test it there while users are still on blue, and then flip a switch that sends all traffic to green. If something goes wrong, you flip the switch back.

The key property: **the old version is never destroyed during the release**, so going back is a traffic change, not a redeployment.

---

## 2. The example application

Imagine a small online bookshop called `bookshop-web`:

- A web server (Node.js, but the language does not matter) that renders pages and an API under `/api`.
- A PostgreSQL database that stores books, orders, and users.
- A version number, shown in the page footer, so we can see which version a user is on.

Version 1.4 is live today. Version 1.5 adds a "wishlist" feature.

We have two identical environments:

| | Blue (live today) | Green (idle today) |
|---|---|---|
| Application servers | 3 instances running v1.4 | 3 instances, empty or stopped |
| Database | Shared production database | Same shared production database |
| Address users hit | Through the **router** | Through the **router** (not public) |

The **router** (also called a load balancer or traffic switch) is the single public entry point. It is the only thing that decides whether a request goes to blue or green. Everything else is hidden behind it.

Notice one detail in the table: both environments talk to the **same database**. That is the usual setup and is the source of the hardest part of this pattern, covered in section 7.

---

## 3. The deployment sequence, step by step

Assume the router currently points at **blue**.

### Step 1: Deploy the new version to the idle environment

Install version 1.5 on the **green** servers. Blue keeps serving users normally. Nothing a user sees has changed.

```
Router  ──►  BLUE   (v1.4)   ← live, serving all users
             GREEN  (v1.5)   ← deployed, not yet receiving traffic
```

### Step 2: Check that green is healthy

Before any test traffic, confirm the green servers start and respond. Most teams use a **health check** endpoint, for example `GET /healthz` that returns `200 OK` only when the app can reach the database and its config is loaded.

### Step 3: Test green privately

Green is not yet reachable by the public, so you test it through a **separate internal address** that bypasses the router. Typical tests:

- Automated smoke tests: "Can I load the home page? Log in? Add a book to a cart?"
- Checks that the footer shows `v1.5`.
- Manual check of the new wishlist feature by the team.
- Optional: run the real test suite against the green address.

```
Tester ──►  green.internal.example   (v1.5)   ← only the team can reach this
Users  ──►  Router ──► BLUE (v1.4)            ← unaffected
```

If the tests fail, you stop. Blue is still serving everyone, so the failure costs nothing for users. You fix the problem, redeploy to green, and test again.

### Step 4: Switch traffic to green

Change the router so it sends all new requests to green. This is usually one configuration change, or a single API call to the load balancer. It takes seconds.

```
Router  ──►  GREEN  (v1.5)   ← now live
             BLUE   (v1.4)   ← idle, still running, still v1.4
```

Users now get v1.5 on their next request. Blue is still running v1.4 untouched.

### Step 5: Watch, then decide

Keep blue running for a set period, commonly 30 minutes to a few hours. Watch error rates, response times, and logs for green. Then choose one of two outcomes:

- **Everything is fine:** leave green live. Blue becomes the idle environment, ready for the next release. (Many teams later update blue to v1.5 so both match again.)
- **Something is wrong:** roll back (section 6).

---

## 4. Which environment serves live traffic?

Only one at a time. The router is the answer to "which one is live right now?":

- The router holds a single setting: `active = blue` or `active = green`.
- Users never address blue or green directly. They always address the router's public name, for example `www.bookshop.example`.
- The "live" label is just that setting. Blue and green have no inherent roles. Next release, the roles swap: the idle one gets the new version.

This is why the pattern is called blue-green rather than "old-new": the colors are just two names, and the router decides which is live.

---

## 5. Why this reduces downtime

In a traditional in-place deployment, you stop the application, copy the new version over, and restart it. During that gap, users see errors or a maintenance page. Even a "rolling" update that replaces servers one by one can leave two versions mixed together for a while.

Blue-green changes the order of work:

- **The new version is fully running and tested before users touch it.** Preparation happens while blue is still serving.
- **The switch itself is near-instant.** The only user-visible moment is the change at the router, which is measured in seconds.
- **The old version stays intact.** If the new version misbehaves, recovery is just as fast as the switch.

In practice, this is usually zero or near-zero downtime for stateless pages and APIs. The caveats in section 7 explain where it is not zero.

---

## 6. How rollback works

Rollback is the switch in reverse:

```
Before rollback:  Router ──► GREEN (v1.5)   ← bad
After rollback:   Router ──► BLUE  (v1.4)   ← known good, still running
```

You change the router back to blue. Blue has been sitting there unchanged, so it can take traffic immediately. No redeployment, no rebuild, no restore from backup.

### What must be true for rollback to work

This is the most important section. Rollback only works if all of these hold:

1. **The old environment is still running.** If you shut blue down right after the switch, you have no quick way back. Keep it up for the watch period.
2. **The old environment is still correct.** It must not have been modified, patched, or overwritten during the release.
3. **The old version can work with the current data.** This is the hard one. Blue runs v1.4, and it reads and writes the same database that green wrote v1.5 data into. If v1.5 changed the database in a way v1.4 cannot understand, rolling back breaks blue too. Section 7 covers how to design for this.
4. **The old version can work with the current configuration and secrets.** If v1.5 needs a new environment variable or a new API key, and you removed the old one, blue may fail. Keep config backward-compatible.
5. **The router change can be made quickly and reliably.** Test the switch itself before you need it. Know who can make it and how.
6. **Sessions and cached data survive the switch.** If users hold login tokens or cookies that only green understands, rolling back may log them out or cause errors. Keep session formats compatible across both versions, or store sessions in a shared place.

If you cannot confirm points 1 through 3, blue-green does not give you a safe rollback. It gives you a fast switch to a version that may not work.

---

## 7. The complications

### 7.1 Database changes

This is the central difficulty. Blue and green share one database, so the database must work with **both** versions during the release. That means every database change has to be **backward-compatible** with the old version.

Consider the wishlist feature in v1.5, which needs a new column. A naive approach fails:

- Bad: Rename `users.email` to `users.contact_email` in the same release. Blue (v1.4) queries `email` and breaks the moment green switches on, and rolling back does not fix the data already renamed.

A safer approach is the **expand and contract** pattern, usually spread across several releases:

1. **Expand:** Add the new column or table. Leave the old one in place. Both versions still work. Blue ignores the new column.
2. **Migrate code:** Deploy code that writes to both the old and new locations, and reads from the new one where possible.
3. **Backfill:** Copy existing data into the new location.
4. **Contract:** Once no running version uses the old column, remove it in a later release.

For the wishlist example, v1.5 only adds a new `wishlists` table. Adding a table is backward-compatible: blue never touches it. So v1.5 can ship with a simple expand step, and the contract step comes much later if ever.

Practical rules:

- Run migrations **before** the switch, so green's schema is ready when it goes live.
- Never run a migration that makes the old version crash.
- Do not drop columns or tables in the same release that stops using them.
- Treat "the database schema is forward and backward compatible" as a release requirement, not an afterthought.

### 7.2 In-flight requests

An **in-flight request** is one a user started on blue that is still being processed when the switch happens. Example: a user submits a checkout form at the moment you flip the router.

Possible problems:

- The request started on blue and finishes on blue, but its response is sent while the router is already pointing to green. Usually fine, but a multi-step process could span both versions.
- A user adds a book to their cart on blue, then the next click goes to green. If green's cart format differs, the cart may look empty or break.
- Long-running jobs (file uploads, reports, background tasks) may be interrupted if blue is shut down too early.

Ways to handle this:

- **Drain connections.** Before shutting blue down, tell the router to stop sending *new* requests to blue but let existing ones finish. Most load balancers support this as "connection draining" with a timeout, for example 60 seconds.
- **Keep blue alive for longer than your slowest request.** Your watch period usually covers this, but check it.
- **Make multi-step flows compatible.** Store state in a shared place (database, shared cache) rather than in one version's memory, so either version can continue the work.
- **Make writes idempotent where possible.** If a request is retried on the other version, it should not create a duplicate order.
- **Handle background jobs separately.** Let old workers finish their current job, then stop them, and start new workers on green. Do not let two versions process the same queue item in conflicting ways.

### 7.3 Stateful data in the application

If the app keeps data in memory or on local disk (for example, an uploaded file cache on the server's disk), blue and green do not share it. Move that state to shared storage before using this pattern.

---

## 8. Extra infrastructure cost

Blue-green doubles the number of application servers you run, at least during a release:

- **Steady state:** You need enough capacity for live traffic in one environment, plus an idle one. If live traffic needs 3 servers, you pay for 6 unless the idle one is scaled down.
- **During a release:** Both environments run at full size for the test and watch period.
- **Cost-saving options:**
  - Keep the idle environment small or stopped, and scale it up just before the switch. This adds a few minutes of setup per release and a risk of the scale-up failing.
  - Use auto-scaling so green grows only when needed.
  - Use the idle environment as a staging area for other tests.

The database is usually **not** doubled. Both environments share it, so there is one copy of the data and one set of backups. That keeps the cost increase smaller than doubling everything, but it is also why database compatibility (section 7.1) is essential.

Some teams avoid this cost entirely with **rolling** or **canary** deployments, which trade some of blue-green's simplicity and fast rollback for lower cost. Blue-green is a good fit when fast rollback and predictable switches matter more than the extra servers.

---

## 9. Full timeline for one release

| Stage | Router points to | Blue | Green | Users affected? |
|---|---|---|---|---|
| 0. Before | Blue | v1.4 live | Idle | No |
| 1. Migrate DB (expand only) | Blue | v1.4 live | Idle | No, if backward-compatible |
| 2. Deploy v1.5 to green | Blue | v1.4 live | v1.5 deployed | No |
| 3. Test green privately | Blue | v1.4 live | v1.5 under test | No |
| 4. Switch router to green | Green | v1.4 idle, kept running | v1.5 live | Yes, from next request |
| 5. Watch for 30–120 min | Green | Idle, ready | v1.5 live | Yes, monitoring |
| 6a. Success: finish | Green | Update to v1.5 or leave idle | v1.5 live | Done |
| 6b. Failure: roll back | Blue | v1.4 live | v1.5 idle | Users back to v1.4 |

---

## 10. Checklist before your first blue-green release

- [ ] Both environments are defined the same way (same config, same OS, same dependencies), so they behave the same.
- [ ] A health check endpoint exists and is used by the router.
- [ ] You can reach each environment privately for testing.
- [ ] The router switch is scripted or one-click, and you have tested it in a non-production setting.
- [ ] Database changes are backward-compatible with the previous version.
- [ ] Sessions and shared state work across both versions.
- [ ] Connection draining is enabled on the router.
- [ ] The idle environment is kept running for the watch period.
- [ ] You know who makes the rollback decision, and what signals trigger it (for example, error rate above 1% for 5 minutes).
- [ ] You have rehearsed rollback at least once.

---

## 11. Summary

- Two identical environments: one live (blue), one idle (green).
- Deploy and test the new version on the idle one while users stay on the live one.
- Flip the router to switch all traffic to the new version in seconds.
- Keep the old version running so rolling back is also a switch.
- The hard parts are the **shared database**, which must work with both versions, and **in-flight requests**, which must finish cleanly during the switch.
- The cost is roughly double application capacity during releases, but the database is usually shared.
- Rollback works only if the old environment is still running, unchanged, and compatible with the current data and configuration.
