(() => {
  'use strict';

  const NAME_KEY = 'household-list:name';
  const POLL_MS = 3000;
  const NAME_RE = /^[\p{L}\p{N} .'-]{1,40}$/u;

  const els = {
    gate: document.getElementById('gate'),
    nameForm: document.getElementById('name-form'),
    nameInput: document.getElementById('name-input'),
    nameError: document.getElementById('name-error'),
    app: document.getElementById('app'),
    who: document.getElementById('who'),
    changeName: document.getElementById('change-name'),
    addForm: document.getElementById('add-form'),
    itemInput: document.getElementById('item-input'),
    status: document.getElementById('status'),
    items: document.getElementById('items'),
    history: document.getElementById('history'),
  };

  let me = localStorage.getItem(NAME_KEY) || '';
  let state = { rev: -1, items: [], history: [] };
  let offline = false;
  let polling = false;
  const pending = new Set(); // item ids with a request in flight on this device

  async function api(method, url, body) {
    const opts = { method, headers: {} };
    if (body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(url, opts);
    } catch {
      throw new Error("Can't reach the server. Your change was not saved.");
    }
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON body */ }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status}).`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function setStatus(text, isError = false) {
    els.status.textContent = text;
    els.status.className = isError ? 'status error' : 'status';
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleString([], {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  }

  function applyState(next) {
    if (next.rev === state.rev) return;
    state = next;
    renderItems();
    renderHistory();
  }

  function renderItems() {
    els.items.replaceChildren();
    if (!state.items.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Nothing on the list yet.';
      els.items.append(li);
      return;
    }
    const open = state.items.filter((i) => !i.bought);
    const done = state.items.filter((i) => i.bought);
    for (const item of [...open, ...done]) {
      els.items.append(renderItem(item));
    }
  }

  function renderItem(item) {
    const li = document.createElement('li');
    li.className = 'item' + (item.bought ? ' bought' : '');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'check';
    btn.textContent = item.bought ? '✓' : '';
    btn.setAttribute('aria-pressed', String(item.bought));
    btn.setAttribute('aria-label', `${item.bought ? 'Unmark' : 'Mark'} ${item.text} as bought`);
    btn.disabled = pending.has(item.id);
    btn.addEventListener('click', () => toggle(item));

    const body = document.createElement('div');
    body.className = 'item-body';

    const name = document.createElement('span');
    name.className = 'item-text';
    name.textContent = item.text;

    const meta = document.createElement('small');
    meta.className = 'item-meta';
    meta.textContent = item.bought
      ? `Bought by ${item.boughtBy} · ${formatTime(item.boughtAt)}`
      : `Added by ${item.addedBy} · ${formatTime(item.addedAt)}`;

    body.append(name, meta);
    li.append(btn, body);
    return li;
  }

  const VERBS = { added: 'added', bought: 'bought', unbought: 'unmarked' };

  function renderHistory() {
    els.history.replaceChildren();
    if (!state.history.length) {
      const li = document.createElement('li');
      li.textContent = 'No changes yet.';
      els.history.append(li);
      return;
    }
    for (const ev of state.history) {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = `${ev.by} ${VERBS[ev.action] || ev.action} "${ev.text}"`;
      const time = document.createElement('time');
      time.dateTime = ev.at;
      time.textContent = formatTime(ev.at);
      li.append(text, time);
      els.history.append(li);
    }
  }

  // Fetches the latest list and applies it. Does not touch the status line.
  async function sync() {
    applyState(await api('GET', '/api/state'));
  }

  // Background refresh so everyone sees changes without reloading.
  async function poll() {
    try {
      await sync();
      if (offline) {
        offline = false;
        setStatus('');
      }
    } catch {
      offline = true;
      setStatus("Can't reach the server. Retrying…", true);
    }
  }

  async function toggle(item) {
    if (pending.has(item.id)) return;
    pending.add(item.id);
    renderItems();
    try {
      const data = await api('POST', `/api/items/${encodeURIComponent(item.id)}/toggle`, {
        actor: me,
        expectedVersion: item.version,
      });
      applyState(data.state);
      setStatus('');
    } catch (err) {
      setStatus(err.message, true);
      if (err.status) await sync().catch(() => {});
    } finally {
      pending.delete(item.id);
      renderItems();
    }
  }

  els.addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = els.itemInput.value.trim();
    if (!text) return;
    try {
      const data = await api('POST', '/api/items', { actor: me, text });
      els.itemInput.value = '';
      applyState(data.state);
      setStatus('');
    } catch (err) {
      setStatus(err.message, true);
    }
    els.itemInput.focus();
  });

  els.nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.nameInput.value.trim().replace(/\s+/g, ' ');
    if (!NAME_RE.test(name)) {
      els.nameError.textContent =
        'Use 1–40 letters, numbers, spaces, dots, apostrophes or hyphens.';
      return;
    }
    els.nameError.textContent = '';
    me = name;
    localStorage.setItem(NAME_KEY, me);
    showApp();
  });

  els.changeName.addEventListener('click', () => {
    els.nameInput.value = me;
    els.app.hidden = true;
    els.gate.hidden = false;
    els.nameInput.focus();
  });

  function showApp() {
    els.gate.hidden = true;
    els.app.hidden = false;
    els.who.textContent = me;
    if (!polling) {
      polling = true;
      setInterval(poll, POLL_MS);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) poll();
      });
    }
    poll();
  }

  if (me) {
    showApp();
  } else {
    els.gate.hidden = false;
  }
})();
