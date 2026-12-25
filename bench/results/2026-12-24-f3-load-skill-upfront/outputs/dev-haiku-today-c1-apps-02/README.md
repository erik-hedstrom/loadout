# Household grocery list

One shared list for the house. Anyone can add items, tick them off as bought, and see a history of who added or bought what and when. Built for phones; no accounts, no passwords, no extra packages.

## Requirements

- Node.js 18 or newer (check with `node --version`). Install from https://nodejs.org if needed.
- Everyone's phone on the same Wi-Fi as the computer running the server.

## Setup (Windows)

```bat
cd "C:\path\to\this\folder"
npm test          # optional: runs the shared-list tests
npm start         # starts the server on port 3000
```

Optional: start with the sample data so the list is not empty:

```bat
mkdir data
copy sample-data\list.sample.json data\list.json
npm start
```

The server prints its address. On the computer, open http://localhost:3000.

### Opening it on phones

1. Find the computer's Wi-Fi IPv4 address: run `ipconfig` and look for `IPv4 Address` under the Wi-Fi adapter (for example `192.168.1.42`).
2. On each phone, open `http://192.168.1.42:3000` in the browser (same Wi-Fi).
3. The first time, Windows Firewall will ask whether to allow Node.js on private networks. Allow it. If you skipped it, allow TCP port 3000 for private networks.
4. Optional: "Add to Home Screen" in the browser menu gives an app-like icon.

Environment variables if you need them: `PORT` (default 3000), `HOST` (default 0.0.0.0), `DATA_FILE` (default `data/list.json`).

## How it works

- **Identity:** on first open, each person types their name. It is saved in that phone's browser and attached to every add, tick and history entry. There is no login.
- **Adding:** type an item and tap Add. Adding an item already on the open list is refused, with a message naming the existing item. Comparison ignores case and extra spaces.
- **Ticking off:** tap the round button. Tap it again to undo.
- **Shared view:** every phone refreshes about every 3 seconds, and immediately when you switch back to the app.
- **Simultaneous edits:** each item has a version number. A tick is sent with the version that the phone last saw. If someone else changed the item first, the server refuses the tick, shows "was just changed by someone else", and refreshes. Nothing is overwritten silently. Two people ticking at the same moment: one wins, the other gets the message.
- **Persistence:** every change is written to `data/list.json` before the server confirms it. Writes go to a temporary file first and are then renamed, so a crash mid-save does not corrupt the list. Restarting the server keeps everything.
- **History:** every add, bought and unmarked action is recorded with name, person, and time. The page shows the most recent 200.

## Assumptions

1. **Trusted household, one shared Wi-Fi.** Anyone on the network who can reach port 3000 can read and change the list. That is fine for housemates at home; it is not safe on public Wi-Fi or on the internet.
2. **Names are the identity.** Two housemates who both type "Sam" cannot be told apart. Agree on distinct first names.
3. **One server process.** Conflict handling depends on a single server process owning `data/list.json`. Do not run two copies against the same file.
4. **The computer is on whenever someone wants the list.** There is no cloud hosting in this version.
5. **Plain-text names are fine.** Item names are shown as text only; nothing is rendered as HTML.
6. **Polling, not live push.** Changes appear within about 3 seconds, not instantly.

## Not in version 1 (deliberately)

- Deleting or editing item names, quantities, categories, or notes.
- "Clear bought items". The bought section keeps growing until a later version adds this.
- Per-person accounts, passwords, or notifications.
- Offline use: if the server is unreachable, the page shows a "Retrying" banner and does not queue changes.

## Verification

### Automated tests

```bat
npm test
```

`test/shared-list.test.js` starts real servers on random local ports and checks:

- add records the adder and appears for other clients;
- bought and unbought record the right person and history entry;
- a stale tick gets a 409 conflict and does not overwrite the newer change;
- five simultaneous ticks on one item: exactly one succeeds;
- 25 simultaneous adds are all kept with matching history;
- duplicate names are refused, ignoring case;
- invalid input returns 400, unknown item returns 404;
- data survives a server restart;
- only the allowed static files are served.

### Manual two-phone check (about 2 minutes)

1. Start the server. Open the page on phone A and enter "Sam". On phone B enter "Alex".
2. On A, add "Oat milk". Within about 3 seconds it appears on B with "Added by Sam".
3. On B, tap the round button next to "Oat milk". It moves to Bought on both phones, with "Bought by Alex". The history on both shows "Alex bought Oat milk".
4. Race test: add "Eggs". On both phones, open the page and tap the button at the same moment. Exactly one tick succeeds. The other phone shows "was just changed by someone else" and the item appears in Bought.
5. Duplicate: on A, add "oat milk" in lower case. It is refused with `"Oat milk" is already on the list.`
6. Restart: stop the server (Ctrl+C), start it again, and refresh both phones. Everything is still there.
7. Name change: tap "Change name" and confirm the new name appears on the next add.

## Files

| File | Purpose |
| --- | --- |
| `server.js` | HTTP server, JSON API, persistence, conflict checks |
| `public/index.html`, `app.js`, `styles.css` | Phone UI |
| `test/shared-list.test.js` | Automated checks of the shared-list flow |
| `sample-data/list.sample.json` | Realistic starter data (copy to `data/list.json`) |
| `package.json` | `npm start` and `npm test` |

## API (for reference)

- `GET /api/list` returns `{ items, history }`.
- `POST /api/items` with `{ "name", "by" }` returns 201 with the item, 409 `duplicate`, or 400.
- `POST /api/items/:id/toggle` with `{ "by", "baseVersion" }` returns 200 with the item, 409 `conflict` with the current item, 404, or 400.
