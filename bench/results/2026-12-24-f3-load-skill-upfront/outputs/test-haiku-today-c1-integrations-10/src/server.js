'use strict';

require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { loadConfig } = require('./config');
const { createAuth, AuthError } = require('./auth');

const cfg = loadConfig();
const auth = createAuth(cfg);

const app = express();
app.disable('x-powered-by');
if (cfg.isProd) app.set('trust proxy', 1); // needed for secure cookies behind a load balancer / reverse proxy

app.use(
  session({
    name: 'sid',
    secret: cfg.sessionSecret,
    resave: false,
    saveUninitialized: false,
    // NOTE: the default MemoryStore is for local development only. Use a shared store (e.g. Redis) in production.
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: cfg.isProd,
      maxAge: 8 * 60 * 60 * 1000,
    },
  })
);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(title, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head><body>${body}</body></html>`;
}

function requireUser(req, res, next) {
  if (req.session.user) return next();
  return res.redirect('/auth/login');
}

// Maps AuthError codes to HTTP status codes. Cancellation is not an error page, so it gets 200.
const STATUS_BY_CODE = {
  cancelled: 200,
  tenant_not_allowed: 403,
};

app.get('/', (req, res) => {
  const u = req.session.user;
  res.send(
    page(
      'Home',
      u
        ? `<p>Signed in as ${esc(u.name || u.email)}.</p>
           <p><a href="/dashboard">Dashboard</a></p>
           <form method="post" action="/auth/logout"><button type="submit">Sign out</button></form>`
        : `<p>You are not signed in.</p><p><a href="/auth/login">Sign in with Microsoft</a></p>`
    )
  );
});

app.get('/auth/login', async (req, res, next) => {
  try {
    const url = await auth.beginLogin(req.session);
    req.session.save((err) => (err ? next(err) : res.redirect(url)));
  } catch (err) {
    next(err);
  }
});

app.get('/auth/callback', async (req, res, next) => {
  let identity;
  try {
    identity = await auth.completeLogin(req.session, req.query);
  } catch (err) {
    if (err instanceof AuthError) {
      console.warn(`[auth] ${err.code}${err.detail ? ` - ${err.detail}` : ''}`);
      const status = STATUS_BY_CODE[err.code] || 400;
      const heading = err.code === 'cancelled' ? 'Sign-in cancelled' : 'Sign-in failed';
      return res
        .status(status)
        .send(
          page(
            heading,
            `<h1>${esc(heading)}</h1><p>${esc(err.message)}</p>
             <p><a href="/auth/login">Try again</a> &middot; <a href="/">Home</a></p>`
          )
        );
    }
    return next(err);
  }

  // Issue a new session ID on login to prevent session fixation.
  req.session.regenerate((regenErr) => {
    if (regenErr) return next(regenErr);
    req.session.user = identity;
    return req.session.save((saveErr) => (saveErr ? next(saveErr) : res.redirect('/dashboard')));
  });
});

app.get('/dashboard', requireUser, (req, res) => {
  const u = req.session.user;
  res.send(
    page(
      'Dashboard',
      `<h1>Dashboard</h1>
       <p>Name: ${esc(u.name)}</p>
       <p>Email: ${esc(u.email)}</p>
       <p>Tenant ID: ${esc(u.tid)}</p>
       <form method="post" action="/auth/logout"><button type="submit">Sign out</button></form>`
    )
  );
});

// POST, not GET, so other sites cannot sign users out with a simple link or image.
app.post('/auth/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('sid', { httpOnly: true, sameSite: 'lax', secure: cfg.isProd });
    return res.redirect(auth.logoutUrl());
  });
});

app.use((err, req, res, next) => {
  console.error('[server] unhandled error:', err && err.message);
  if (res.headersSent) return next(err);
  return res.status(500).send(page('Error', '<p>Something went wrong. Please try again.</p>'));
});

app.listen(cfg.port, () => {
  console.log(`Listening on ${cfg.appBaseUrl} (tenant: ${cfg.tenant})`);
});
