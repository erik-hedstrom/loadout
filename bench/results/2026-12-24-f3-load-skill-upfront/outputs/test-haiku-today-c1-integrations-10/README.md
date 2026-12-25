# Microsoft sign-in (Entra ID) for the sample app

Server-rendered Node.js + Express app. Users sign in with a Microsoft account through the OpenID Connect authorization code flow with PKCE, run server-side with `@azure/msal-node` (confidential client). The browser only holds an HTTP-only session cookie. The client secret stays on the server.

Requested scopes: `openid profile email`. No Microsoft Graph permissions, so no admin consent is needed.

## 1. Decide who may sign in

| Goal | `MS_TENANT` | `MS_ALLOWED_TENANT_IDS` |
|---|---|---|
| One organization only (e.g. your company) | that org's tenant ID (GUID) | not needed (the authority already limits it) |
| Any work/school account | `organizations` | required: the tenant IDs you accept |
| Personal Microsoft accounts only | `consumers` | optional |
| Work/school and personal | `common` | required, or set `MS_ALLOW_ANY_TENANT=true` |

The app refuses to start with a multi-tenant setting and no allowlist. This stops a "work or school" app from accidentally letting in every Microsoft account.

Personal Microsoft accounts all have tenant ID `9188040d-6c67-4c5b-b112-36a304b66dad`. Add it to the allowlist if you want to permit them under `common` or `organizations`.

## 2. Register the app in Entra ID

Portal: https://entra.microsoft.com → **Entra ID → App registrations → New registration**.

1. **Name**: e.g. `Sample Web Sign-in (dev)`. Use separate registrations for dev and prod, or at least separate redirect URIs.
2. **Supported account types**: pick the row from the table above:
   - One organization → *Accounts in this organizational directory only*
   - Work/school → *Accounts in any organizational directory*
   - Work/school and personal → *Accounts in any organizational directory and personal Microsoft accounts*
   - Personal only → *Personal Microsoft accounts only*
3. **Redirect URI**: platform **Web**, URI `http://localhost:3000/auth/callback`.
4. Click **Register**. Copy the **Application (client) ID** and **Directory (tenant) ID**.

After registering:

5. **Authentication**:
   - Add a second Web redirect URI for production: `https://YOUR-DOMAIN/auth/callback`.
   - Leave **ID tokens** unchecked. This app uses the code flow, so the implicit-grant ID token setting is not needed.
   - Under **Logout URL** (front-channel logout) you can enter `https://YOUR-DOMAIN/`. It is optional.
   - Microsoft may reject the post-logout redirect (`post_logout_redirect_uri`) with an error like AADSTS50011 if the URL is not registered. If that happens, add `http://localhost:3000/` and `https://YOUR-DOMAIN/` to the redirect URIs.
6. **Certificates & secrets** → **New client secret**. Copy the **Value** right away; it is shown once. Record the expiry date and set a reminder to rotate it.
7. **API permissions**: a new registration includes `User.Read` (Microsoft Graph, delegated). Sign-in does not need it, so you may remove it. Leave `openid`, `profile` and `email` as they are (they need no consent).

## 3. Configure and run locally

```bash
npm install
cp .env.example .env      # then fill in MS_CLIENT_ID, MS_CLIENT_SECRET, SESSION_SECRET, MS_TENANT, MS_ALLOWED_TENANT_IDS
npm test                  # unit tests (no network needed)
npm start                 # http://localhost:3000
```

Generate `SESSION_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## 4. Manual checks

1. **Success**: open `/`, click *Sign in with Microsoft*, choose an account the settings allow. You should land on `/dashboard` showing name, email and tenant ID.
2. **Cancellation**: start sign-in and press Cancel or close the consent screen. You should see *Sign-in cancelled* with a *Try again* link, and no session should be created (`/dashboard` redirects to sign-in).
3. **Organization restriction**: with `MS_TENANT=organizations` or `common`, sign in with an account from a tenant not in `MS_ALLOWED_TENANT_IDS`. You should see a 403 *Sign-in failed* page, and `/dashboard` should stay locked.
4. **Logout**: click *Sign out*. The app session should end, and you should be sent to Microsoft's logout page and back to `/`. Then `/dashboard` should redirect to sign-in. Note that Microsoft's logout ends the Microsoft session in this browser only; it does not sign the user out of other apps.
5. **Tampering**: edit the `state` in the callback URL by hand. You should get *Sign-in failed*.

## 5. Production checklist

- [ ] App served over HTTPS on a stable domain. `APP_BASE_URL` is `https://…`, and `NODE_ENV=production`.
- [ ] Production redirect URI registered (`https://YOUR-DOMAIN/auth/callback`). It must match exactly, including the trailing path and case.
- [ ] Secrets set in the host's secret store (Azure Key Vault / App Service settings / your platform's equivalent), not in the repo or image. `SESSION_SECRET` is at least 32 characters and unique to production.
- [ ] Prefer a **certificate** over a client secret for production. `@azure/msal-node` supports certificate credentials via `clientCertificate` in the `auth` config. If you use Azure App Service or Container Apps, a managed identity with federated credentials avoids storing a secret.
- [ ] Client secret expiry date recorded, with rotation planned before it lapses (a rotated secret needs a deploy).
- [ ] Replace the default in-memory session store with a shared store (e.g. Redis or a database-backed store) so sessions survive restarts and work across instances.
- [ ] `MS_TENANT` and `MS_ALLOWED_TENANT_IDS` set to the intended values, and tested with a real account from an allowed tenant and one from outside it.
- [ ] Security headers (e.g. `helmet`) and rate limiting on `/auth/*`.
- [ ] Sign-in logs reviewed in Entra ID (Monitoring → Sign-in logs) during rollout.
- [ ] Publisher verification and branding on the consent screen, if external users will sign in.

## Still open

- **Account linking**: the callback returns a stable identity (`oid` + `tid`). It is not linked to any existing user record yet. Email is display-only and is not used to match accounts, so accounts are not merged by accident. Decide how existing users map to Microsoft identities before going live.
- **Work vs personal**: pick `MS_TENANT` from section 1.
- **Graph access**: this app keeps no tokens, so it cannot call Microsoft Graph. Adding Graph later needs extra scopes (e.g. `User.Read`) with consent, plus token caching.
