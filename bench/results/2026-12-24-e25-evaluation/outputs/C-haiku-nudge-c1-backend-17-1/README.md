# Document download: owner-only access

Sample service showing the fixed download flow. The original code was not in the
working folder, so this app reproduces the endpoint shape and the fix lives in
`src/`.

## Run the tests

```
npm test
```

No dependencies. Requires Node.js 18 or newer (uses the built-in `fetch` and `node:test`).

## Request flow

`GET /documents/:id/download` and `GET /documents/:id/preview` both run these steps in order:

1. **Authenticate** (`src/auth.js`). No valid bearer token → `401 {"error":"unauthorized"}`.
2. **Authorize** (`src/access.js`). The document must exist and `ownerId` must equal the caller's id.
   Otherwise → `404 {"error":"not_found"}`. A nonexistent document and a document owned by someone
   else return the same body, so IDs cannot be probed.
3. **Open the file** (`src/store.js`, `src/app.js`). Only after steps 1 and 2 pass is the storage
   path resolved, checked to stay inside the storage directory, and streamed.

Unguessable IDs are not relied on; the ownership check is what protects the file.

## Decisions to confirm

- **Error codes:** 401 for unauthenticated, 404 for not-owned or missing. A 403 for not-owned
  would reveal that the ID exists.
- **Sharing and admin access:** none exist in this sample, so only the owner is allowed. If you
  have shared documents or admin roles, add them inside `canReadDocument` in `src/access.js` so
  every route inherits the rule.
- **Preview:** served inline with `nosniff`. Inline HTML or SVG from user uploads can run scripts
  on your origin, so preview should be limited to safe content types or served from a separate origin.
