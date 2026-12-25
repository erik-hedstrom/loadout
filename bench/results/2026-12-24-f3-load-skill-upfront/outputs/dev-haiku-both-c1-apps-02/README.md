# Household grocery list

A shared grocery list for the house. Anyone on the home Wi-Fi can add items, tick them off, and see a history of who changed what and when. It works in a phone browser and needs no accounts and no npm packages.

## Files

| Path | What it is |
| --- | --- |
| `server.js` | HTTP server: serves the page and the JSON API |
| `store.js` | Data layer: items, history, version checks, saving to disk |
| `public/index.html`, `public/app.js`, `public/styles.css` | Phone web page |
| `test/store.test.js`, `test/server.test.js` | Automated tests (Node built-in test runner) |
| `data/list.json` | Created on first run. This is the whole list and its history. Back it up if you care about it. |

## Setup (Windows, one computer always on at home)

1. **Install Node.js 18 or newer** (LTS from https://nodejs.org). Check with `node --version` in PowerShell.
2. Open PowerShell in this folder:
   ```powershell
   cd "$WORK"
   ```
   Move the folder somewhere permanent first (for example `C:\Users\USER\household-groceries`). The data file lives inside it.
3. Run the tests (optional but recommended):
   ```powershell
   npm test
   ```
4. Start the server:
   ```powershell
   npm start
   ```
   It prints a line like `phones on the same Wi-Fi: http://192.168.1.23:3000`.
5. **Allow the firewall prompt** for Node.js on *Private* networks. If you missed it, add an inbound rule for TCP port 3000, or run `ipconfig` to confirm the IP.
6. On each phone (on the same Wi-Fi), open that address in the browser. Optionally use "Add to Home Screen" so it opens like an app.
7. Each housemate enters their name once. That name is stored on that phone and shows on everything they change.

Settings (environment variables, optional):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Set to `127.0.0.1` to allow only this computer |
| `DATA_FILE` | `data/list.json` | Where the list is saved |

The server must keep running for the list to work. If the computer sleeps, the list is unreachable until it wakes up. Consider turning off sleep for the computer that hosts it.

## How it behaves

- **Adding:** anyone can add an item. Retrying after a dropped connection will not create duplicates.
- **Checking off:** tapping the circle marks an item bought, and tapping again un-marks it. The change shows who did it.
- **Visibility:** each phone refreshes the list every 2.5 seconds, and again when the tab becomes visible.
- **Simultaneous edits:** every item has a version number. A check-off is applied only if the phone was looking at the current version. Otherwise the server returns a conflict, the phone shows "*Sam just changed "Eggs"*…", and the list refreshes. Nothing is silently overwritten. Two phones adding different items at the same moment both succeed.
- **History:** every add, tick and un-tick is recorded with the name and time. The page shows the most recent 500 entries. The file keeps all of them.

## Key assumptions

1. **Trust-based identity.** Names are typed, not verified. This suits a house of friends, not a public service. If two housemates pick the same name, the history cannot tell them apart. Pick distinct first names.
2. **Trusted home network, no login.** Anyone on the Wi-Fi who can reach the address can change the list. Do not expose the port to the internet. The server has no HTTPS, so do not send passwords through it.
3. **One computer hosts it.** The data file is local, so there is one copy of the list and no sync service.
4. **Small household scale.** The whole list is sent on each refresh, which is fine for hundreds of items, not thousands.
5. **Out of scope for v1:** deleting items, editing names, categories, quantities, and sorting by aisle. Items you added by mistake can be left on the list or un-ticked. Removing them needs a file edit or a v2 change.

## Verification

### Automated tests

```powershell
npm test
```

These cover:
- adding items and recording the adder and time
- retried adds not duplicating
- check-off, version bump, and history entries
- a stale check-off getting 409 and leaving the newer change untouched
- restart: items, versions and history persist from `list.json`
- HTTP flow between two housemates, including the 409 response
- bad input returning 400 and unknown items returning 404
- the page and script being served

### Manual check on two phones (about 2 minutes)

1. Phone A: open the address, enter "Sam", add *Oat milk*.
2. Phone B: enter "Priya". Within about 3 seconds *Oat milk* appears under "To buy", with "Added by Sam".
3. Phone B: tap the circle. The item moves to "Bought", reads "Bought by Priya", and History shows `Priya marked bought "Oat milk"`.
4. Phone A: within about 3 seconds the same change appears without a reload.
5. Restart test: stop the server (Ctrl+C), start it again with `npm start`, and reload a phone. The items and history are still there.

The conflict path (409 with "*X just changed …*") is hard to trigger by hand, because the 2.5-second refresh usually updates a phone before anyone taps. It is covered by `test/server.test.js` ("two phones acting on the same old view"). In real use it appears only when two people tap the same item within a few seconds of each other.
