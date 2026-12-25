# Household grocery list

One shared grocery list for the house. Anyone can add items, check them off,
and see a history of who changed what and when. It runs as a small web app
on one PC and works in a phone browser on the same Wi-Fi. No accounts, no
install on phones, no outside services.

## Setup (Windows 11)

1. **Install Node.js 18 or newer (LTS)** from https://nodejs.org and accept the defaults.
   Check it in PowerShell: `node --version`
2. **Open PowerShell in this folder**
   (Shift + right-click the folder → "Open in Terminal").
3. **Run the tests** (optional, but recommended once):
   ```powershell
   npm test
   ```
   All tests should pass. The output ends with a summary showing `# fail 0`.
4. **Start the list:**
   ```powershell
   npm start
   ```
   Leave this window open. The list is served while it runs. Stopping it with
   Ctrl+C stops the list for everyone.
5. **Find this PC's address on the home network:**
   ```powershell
   ipconfig
   ```
   Look for `IPv4 Address` under your Wi-Fi adapter, for example `192.168.1.20`.
6. **Open the list on each phone** (same Wi-Fi) at `http://192.168.1.20:3000`
   (use your own address). On the first Windows run, allow Node.js access on
   **Private** networks when the firewall asks. Otherwise phones cannot connect.
7. **Add to home screen (optional):** in the phone browser, use "Add to Home Screen"
   so it opens like an app.

Settings (set as environment variables before `npm start`, all optional):

| Variable    | Default                     | Purpose                              |
|-------------|-----------------------------|--------------------------------------|
| `PORT`      | `3000`                      | Port to listen on                    |
| `HOST`      | `0.0.0.0`                   | Use `127.0.0.1` to allow this PC only |
| `DATA_FILE` | `data\list.json` in this folder | Where the list is saved          |

Example: `$env:PORT=8080; npm start`

## How it works

- **One list.** The PC running `npm start` holds the list. Phones read and write
  to it over the home network.
- **Who made a change.** Each person types their name once on their phone. It is
  saved in that phone's browser. Every add, check-off, and uncheck is recorded
  with that name and the time.
- **Shared view.** Phones refresh the list every 3 seconds, and again when you
  switch back to the browser tab. A change appears on the other phones within a
  few seconds.
- **Simultaneous edits.** Every item has a version number. Checking an item
  sends the version the phone was showing. If someone else changed that item
  first, the server refuses the second change, shows a message ("was just changed
  by someone else"), and refreshes the phone. Nothing is silently overwritten.
  Different items can be edited at the same moment without any conflict.
- **Persistence.** Every change is written to `data\list.json` before it is shown.
  The file is replaced safely (written to a temp file, then renamed), so a crash
  mid-save does not corrupt the previous state. Restarting the server keeps everything.

## Key assumptions

1. **Trusted household on a home network.** There are no passwords or logins. Anyone
   on the Wi-Fi who can reach the PC can read and edit the list. Do not expose the
   port to the internet (no router port forwarding).
2. **Names are self-declared.** "Sam" is whatever a person types. Two housemates
   with the same first name would look identical in the history. Use distinct names
   (for example "Sam" and "Sam K").
3. **One PC is always on** when people shop. If it is off, phones show
   "Can't reach the server" and no changes are saved.
4. **Small list.** A household's list is a few hundred items at most. The whole list
   is sent to phones on each refresh, which is fine at that size.
5. **Node.js 18+ on Windows.** No npm packages are installed; there is nothing to download beyond Node.
6. **Out of scope for v1:** deleting items, clearing bought items, quantities,
   categories, and push notifications. Bought items stay visible at the bottom of
   the list with a strike-through, and the history keeps everything.

## Verification checklist

Automated (`npm test`):

- `test/store.test.js`: add records author and time; invalid names/items are
  rejected; check-off and uncheck record who did it; a stale change is rejected
  with 409; two simultaneous check-offs of the same item produce exactly one
  winner; simultaneous edits to different items both succeed; changes survive a
  restart.
- `test/flow.test.js`: over real HTTP, Maya adds an item, Sam sees it, Sam checks
  it off, Maya's stale tap is rejected, and Maya's refreshed view shows
  "Sam bought" and "Maya added" in the history.

Manual, with two phones (or a phone and a PC browser):

1. Phone A: enter the name "Maya" → the list appears.
2. Phone B: enter "Sam" → the list shows what Maya has added so far.
3. Phone A: add "Oat milk". Within about 3 seconds, Phone B shows it under
   "Added by Maya", and History shows "Maya added "Oat milk"".
4. Phone B: tap the circle next to "Oat milk". It turns green, the text is
   struck through, and it reads "Bought by Sam". Phone A updates to match.
5. Phone B: tap it again. It returns to the open list and History shows
   "Sam unmarked "Oat milk"".
6. Conflict: put both phones on the same item at the same time. Tap it on Phone A,
   then tap it on Phone B before Phone B refreshes. Phone B should show
   "was just changed by someone else" and then display the current state. The
   history should contain only one of the two changes.
7. Stop and restart `npm start`. Refresh a phone. The list and history are unchanged.
8. Turn off the Wi-Fi on a phone. Its status line should say "Can't reach the server".
   Turn Wi-Fi back on, and it should recover without a reload.

## Files

- `server.js`: HTTP server and routes (`/api/state`, `/api/items`, `/api/items/:id/toggle`).
- `lib/store.js`: list logic, validation, version checks, and safe saving.
- `public/`: the phone web page (`index.html`, `app.js`, `styles.css`).
- `test/`: automated tests.
- `data/list.json`: created on first change. Back this file up to keep the history.
