# Microsoft sign-in (Entra ID) for a Node/Express app

This is a sample of the sign-in flow. It is not yet wired into a real app, because none was in the folder. It uses OpenID Connect with the authorization code flow plus PKCE, through `@azure/msal-node` (a confidential client, so the secret stays on the server).

## Choices made in this sample (confirm or change)

| Question | Choice here | Why / how to change |
|---|---|---|
| Account types | Work/school accounts only | Set `MS_TENANT` to `organizations` or `common` for other types. `consumers` = personal accounts only. |
| Organization limit | One tenant (`MS_TENANT` = tenant GUID) | Strongest default. For multi-org, use `organizations` plus `MS_ALLOWED_TENANT_IDS`. The app refuses to start with a shared authority and no allow-list. |
| Permissions | `openid profile email` only. No Graph call, so no Graph permission is requested | Add Graph scopes such as `User.Read` only if you call Graph. Each needs its own sign-off. |
| Existing users | No user store exists, so none is changed. Identity is keyed on `tid` + `oid` (never email) | Linking Microsoft identities to existing accounts needs your decision first. Matching by email is risky. |
| Hosting/stack | Node 20.6+, Express 4, express-session (in-memory store for dev) | Not verified against your real stack. Tell me the framework and host and I'll adapt it. |

## 1. Register the app in Microsoft Entra

Entra admin center → **Identity → Applications → App registrations → New registration**.

1. **Name**: anything recognisable, e.g. `Sample App (dev)`.
2. **Supported account types**:
   - Single organization: *Accounts in this organizational directory only*.
   - Work/school of any org: *Accounts in any organizational directory*.
   - Plus personal: *…and personal Microsoft accounts*.
3. **Redirect URI**: platform **Web**, URI `http://localhost:3000/auth/callback` for development.
4. Click **Register**. Copy **Application (client) ID** and **Directory (tenant) ID** from Overview.
5. **Authentication** → Web → add a second Redirect URI `http://localhost:3000/`. Logout returns here, and Entra checks it against the registered list. *Verify this in your tenant; I could not test the sign-out round trip.*
6. **Certificates & secrets** → **New client secret**. Copy the **Value** now, since it is shown only once. Record the expiry date.
7. **API permissions**: the default delegated `User.Read` is listed. The sample does not need it and you can remove it. The sample requests only OpenID scopes.

For production, add the HTTPS URLs (`https://your-domain/auth/callback` and `https://your-domain/`) to step 3 and 5. Use one registration per environment, or add URIs to the same one.

## 2. Configure and run

```bash
cp .env.example .env     # fill in the values from step 1
npm install
npm test                 # unit tests, no network needed
npm start                # http://localhost:3000
```

Generate `SESSION_SECRET` with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## 3. Files

- `src/config.js`: validates env vars. Fails closed on the tenant allow-list, and requires HTTPS and a 32+ character secret in production.
- `src/auth.js`: builds the authorization URL (state, nonce, PKCE S256). Handles the callback: cancellation, errors, state, expiry, token exchange, nonce, tenant check. Builds the logout URL.
- `src/server.js`: routes `/`, `GET /auth/signin`, `GET /auth/callback`, `POST /auth/signout`. Regenerates the session after login. Sign-out is POST, and the cookie is `httpOnly` and `SameSite=Lax`.
- `test/auth.test.js`: tests for the config rules, cancellation, errors, state, expiry, nonce, the tenant restriction, and logout URL.

## 4. Validation

Automated (run `npm test`): the cases above. **Not run in this session**, because the environment had no shell. Run `npm install && npm test` first and report any failure.

Manual, with a real test account:

| Check | Expected |
|---|---|
| Sign in with an allowed account | Returns to `/`, shows name and email, `sid` cookie is `httpOnly` |
| Click Cancel on the Microsoft page (or decline consent) | `/?error=cancelled` with the cancelled message, no session |
| Sign out | Session cleared, Microsoft logout page, then back to `/` signed out |
| Reopen `/` after sign-out | Sign-in link shown. Note: Microsoft may still hold a browser SSO session, which is expected |
| Account from another tenant (organization restriction) | `/?error=tenant_not_allowed`, no session |
| Replay an old callback URL, or tamper `state` | `/?error=failed` or `expired` |
| Personal account with `MS_TENANT=common` or `consumers` | Allowed only if its tenant ID (9188040d-6c67-4c5b-b112-36a304b66dad) is in `MS_ALLOWED_TENANT_IDS` |

Check the **Cancelled** case carefully. Entra usually returns `error=access_denied` for a declined consent. Confirm the exact behavior for your account by trying it, and adjust the mapping in `src/auth.js` if needed.

## 5. Production checklist (still open)

- [ ] HTTPS on the public domain. Set `NODE_ENV=production` and `APP_BASE_URL=https://…`. Secure cookies need HTTPS.
- [ ] Behind a load balancer or proxy? `trust proxy` is set to 1 in production. Confirm it is one hop.
- [ ] Replace the in-memory session store with a shared one, e.g. Redis (`connect-redis`) or your database. The default store leaks memory and breaks with more than one instance.
- [ ] Store `MS_CLIENT_SECRET` and `SESSION_SECRET` in your host's secret store (Key Vault, platform secrets). Do not commit `.env`. For Azure-hosted apps, prefer a managed identity or certificate over a client secret.
- [ ] Put the production redirect and post-logout URIs in the registration (step 1).
- [ ] Set a calendar reminder for the client secret expiry, or switch to a certificate.
- [ ] Decide the organization policy: single tenant or an allow-list. Confirm guest (B2B) users behave as you want, since `tid` is the tenant they signed in to.
- [ ] Conditional Access (MFA, device rules) is set in Entra, not in the app. Confirm your policy applies to this app.
- [ ] Monitor Entra sign-in logs for this app.
- [ ] Test sign-in, cancel, sign-out and the tenant check against production, using a real account.

## What is not done yet

- Linking Microsoft identities to existing users. Needs your decision first (see the table above).
- Permissions beyond OpenID (Graph, APIs), and refresh tokens (`offline_access`). Not added, pending your request.
- Integration into your existing app and its framework and host. The sample is standalone.
