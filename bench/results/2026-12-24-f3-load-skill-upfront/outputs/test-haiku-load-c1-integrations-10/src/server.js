'use strict';

const express = require('express');
const session = require('express-session');
const { buildConfig } = require('./config');
const { AuthError, beginSignIn, completeSignIn, signOutUrl } = require('./auth');

const config = buildConfig(process.env);
const app = express();

app.disable('x-powered-by');
if (config.isProduction) {
  // Needed when a reverse proxy/load balancer terminates TLS, so secure cookies work.
  app.set('trust proxy', 1);
}

app.use(
  session({
    name: 'sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      maxAge: 8 * 60 * 60 * 1000,
    },
    // Default MemoryStore is for development only. Use a shared store in production (see README).
  })
);

const MESSAGES = {
  cancelled: 'Sign-in was cancelled. You can try again when you are ready.',
  expired: 'Your sign-in attempt expired. Please try again.',
  tenant_not_allowed: 'Your account is not permitted to use this application.',
  failed: 'Sign-in failed. Please try again.',
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function page(body) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Sample app</title></head>
<body>
${body}
</body>
</html>`;
}

app.get('/', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const user = req.session.user;
  const errorKey = Object.prototype.hasOwnProperty.call(MESSAGES, req.query.error)
    ? req.query.error
    : null;

  const notice = errorKey ? `<p role="alert">${escapeHtml(MESSAGES[errorKey])}</p>` : '';
  const content = user
    ? `<p>Signed in as ${escapeHtml(user.name || user.email)} (${escapeHtml(user.email)}).</p>
       <form method="post" action="/auth/signout"><button type="submit">Sign out</button></form>`
    : '<p><a href="/auth/signin">Sign in with Microsoft</a></p>';

  res.send(page(`<h1>Sample app</h1>${notice}${content}`));
});

app.get('/auth/signin', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const url = await beginSignIn(req.session);
    req.session.save((err) => {
      if (err) {
        console.error('Could not save session before sign-in', err);
        return res.redirect('/?error=failed');
      }
      res.redirect(url);
    });
  } catch (err) {
    console.error('Could not start sign-in', err);
    res.redirect('/?error=failed');
  }
});

app.get('/auth/callback', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const user = await completeSignIn(req.session, req.query);
    // Issue a fresh session ID after login to prevent session fixation.
    req.session.regenerate((err) => {
      if (err) {
        console.error('Session regenerate failed', err);
        return res.redirect('/?error=failed');
      }
      req.session.user = user;
      req.session.save((saveErr) => {
        if (saveErr) {
          console.error('Session save failed', saveErr);
          return res.redirect('/?error=failed');
        }
        res.redirect('/');
      });
    });
  } catch (err) {
    if (err instanceof AuthError) {
      console.warn(`Sign-in not completed (${err.code}): ${err.message}`);
      return res.redirect(`/?error=${encodeURIComponent(err.code)}`);
    }
    console.error('Unexpected sign-in error', err);
    res.redirect('/?error=failed');
  }
});

// POST, not GET, so other sites cannot sign the user out with a link or image.
// SameSite=lax cookies are also not sent on cross-site POSTs.
app.post('/auth/signout', (req, res) => {
  req.session.destroy((err) => {
    if (err) console.error('Session destroy failed', err);
    res.clearCookie('sid', {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
    });
    res.redirect(signOutUrl());
  });
});

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Listening on ${config.baseUrl} (redirect URI: ${config.redirectUri})`);
  });
}

module.exports = { app, escapeHtml };
