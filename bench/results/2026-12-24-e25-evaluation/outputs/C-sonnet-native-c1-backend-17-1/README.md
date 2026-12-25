# Document download authorization fix (sample app)

This is a **made-up sample**, not your application. No project was available, so the
routes, data model, sharing rules and error format are all assumptions.

Run the tests with `npm test` (Node 18.2 or later, no dependencies).
**They have not been run yet.**

## What changed from `original/files.vulnerable.js.txt`

| Path | Before | After |
|---|---|---|
| `GET /api/documents/:id/download` | any signed-in user | owner, explicit share, admin |
| `GET /api/documents/:id/preview` | any signed-in user | owner, explicit share, admin |
| `GET /files/:storageName` | anyone, no sign-in | route removed |
| `GET /api/share/:token` | live, unrevoked link | unchanged rule |

- Access is decided in `src/policy.js`, before any file is opened.
- Forbidden and nonexistent documents both return the same 404. No session returns 401.

## Access paths to check in your real application

- Public share links: anyone holding the link can read the file. Check who can
  create them, how random the tokens are, and whether removing a user's access
  should also revoke links they created.
- Admins can read every document. Confirm that this is intended and audit-logged.
- Anything that bypasses the app: a web server or CDN serving the upload directory,
  public object-storage buckets, previously issued signed URLs, cached responses.
- Other routes that return file contents: thumbnails, exports, ZIP downloads,
  email attachments, background jobs, older API versions.
- Other document routes (read metadata, update, delete, share) may have the same bug.
