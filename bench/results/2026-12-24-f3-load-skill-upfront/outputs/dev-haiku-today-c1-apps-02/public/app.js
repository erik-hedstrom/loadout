(() => {
  'use strict';

  const NAME_KEY = 'household-list:name';
  const POLL_MS = 3000;

  const state = {
    name: (localStorage.getItem(NAME_KEY) || '').trim(),
    items: [],
    history: [],
  };
  const busy = new Set(); // item ids with a request in flight, to stop double taps

  const $ = (id) => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent only: never innerHTML
    return node;
  }

  function fmt(iso) {
    return new Date(iso).toLocaleString([], {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  }

  const VERB = { added: 'added', bought: 'bought', unbought: 'unmarked' };

  let bannerKind = null; // 'network' or 'error'
  function showBanner(message, kind = 'error') {
    const b = $('banner');
    b.textContent = message;
    b.className = `banner ${kind}`;
    b.hidden = false;
    bannerKind = kind;
  }
  function hideBanner(onlyKind) {
    if (onlyKind && bannerKind !== onlyKind) return;
    $('banner').hidden = true;
    bannerKind = null;
  }

  async function api(method, url, body) {
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(url, opts);
    } catch {
      const err = new Error('Cannot reach the list server. Retrying…');
      err.network = true;
      throw err;
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.message || `Something went wrong (HTTP ${res.status}).`);
      err.body = json;
      throw err;
    }
    return json;
  }

  async function refresh() {
    try {
      const snap = await api('GET', '/api/list');
      state.items = snap.items;
      state.history = snap.history;
      hideBanner('network');
      render();
    } catch (err) {
      showBanner(err.message, 'network');
    }
  }

  function renderList(ul, items, emptyText) {
    ul.replaceChildren();
    if (!items.length) {
      ul.append(el('li', 'empty', emptyText));
      return;
    }
    for (const item of items) {
      const li = el('li', item.bought ? 'item is-bought' : 'item');
      const btn = el('button', 'check', item.bought ? '↺' : '✓');
      btn.type = 'button';
      btn.title = item.bought ? 'Mark as not bought' : 'Mark as bought';
      btn.setAttribute('aria-label', item.bought ? `Mark ${item.name} as not bought` : `Mark ${item.name} as bought`);
      btn.disabled = busy.has(item.id);
      btn.addEventListener('click', () => toggle(item));

      const text = el('div', 'item-text');
      text.append(el('span', 'name', item.name));
      text.append(el('small', 'meta', item.bought
        ? `Bought by ${item.boughtBy} · ${fmt(item.boughtAt)}`
        : `Added by ${item.addedBy} · ${fmt(item.addedAt)}`));

      li.append(btn, text);
      ul.append(li);
    }
  }

  function renderHistory() {
    const ol = $('history');
    ol.replaceChildren();
    if (!state.history.length) {
      ol.append(el('li', 'empty', 'No changes yet.'));
      return;
    }
    for (const e of state.history) {
      const li = el('li', 'event');
      li.append(el('span', 'event-text', `${e.by} ${VERB[e.action] || e.action} ${e.itemName}`));
      const time = el('time', '', fmt(e.at));
      time.dateTime = e.at;
      li.append(time);
      ol.append(li);
    }
  }

  function render() {
    const open = state.items.filter((i) => !i.bought);
    const bought = state.items.filter((i) => i.bought);
    $('open-count').textContent = open.length ? `(${open.length})` : '';
    renderList($('open-list'), open, 'Nothing to buy. Add something above.');
    renderList($('bought-list'), bought, 'Nothing bought yet.');
    renderHistory();
  }

  async function toggle(item) {
    if (busy.has(item.id)) return;
    busy.add(item.id);
    try {
      await api('POST', `/api/items/${encodeURIComponent(item.id)}/toggle`, {
        by: state.name,
        baseVersion: item.version,
      });
      hideBanner('error');
    } catch (err) {
      // 409 means someone changed the item first. We show that and never force the change.
      showBanner(err.message, 'error');
    } finally {
      busy.delete(item.id);
      await refresh();
    }
  }

  async function addItem(event) {
    event.preventDefault();
    const input = $('add-input');
    const name = input.value.trim();
    if (!name) return;
    try {
      await api('POST', '/api/items', { name, by: state.name });
      input.value = '';
      hideBanner('error');
    } catch (err) {
      // Duplicate names are refused; keep the text so the user can edit it.
      showBanner(err.message, 'error');
    }
    input.focus();
    await refresh();
  }

  function showNamePanel() {
    $('app-panel').hidden = true;
    $('name-panel').hidden = false;
    $('change-name').hidden = true;
    $('who-label').textContent = '';
    $('name-input').value = state.name;
    $('name-input').focus();
  }

  function showAppPanel() {
    $('name-panel').hidden = true;
    $('app-panel').hidden = false;
    $('change-name').hidden = false;
    $('who-label').textContent = `Signed in as ${state.name}`;
  }

  $('name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('name-input').value.replace(/\s+/g, ' ').trim();
    if (!name) return;
    state.name = name.slice(0, 30);
    localStorage.setItem(NAME_KEY, state.name);
    showAppPanel();
    refresh();
  });

  $('change-name').addEventListener('click', showNamePanel);
  $('add-form').addEventListener('submit', addItem);

  // Pick up other people's changes: poll, and refresh as soon as the phone wakes.
  setInterval(refresh, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });

  if (state.name) showAppPanel();
  else showNamePanel();
  refresh();
})();
