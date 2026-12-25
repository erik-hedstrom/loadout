(function () {
  'use strict';

  const POLL_MS = 2500;
  const NAME_KEY = 'groceries.name';
  const $ = (id) => document.getElementById(id);

  let state = { rev: -1, items: [], events: [] };
  let name = (localStorage.getItem(NAME_KEY) || '').trim();
  const pending = new Set(); // item ids with a check-off request in flight

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // crypto.randomUUID is only available on HTTPS or localhost. Phones opening
  // http://192.168.x.x:3000 would not have it, so generate the id ourselves.
  function newId() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleString([], {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function showStatus(message, isError) {
    const node = $('status');
    node.textContent = message;
    node.className = isError ? 'status error' : 'status';
  }

  function showConnection(online) {
    $('connection').hidden = online;
  }

  async function api(method, url, body) {
    const options = { method, cache: 'no-store', headers: {} };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const res = await fetch(url, options);
    let data = {};
    try {
      data = await res.json();
    } catch (_) {
      // non-JSON response; keep the empty object
    }
    return { ok: res.ok, status: res.status, data };
  }

  async function refresh() {
    try {
      const { ok, data } = await api('GET', '/api/state');
      if (!ok) throw new Error(data.error || 'Could not load the list.');
      showConnection(true);
      if (data.rev !== state.rev) {
        state = data;
        render();
      }
    } catch (_) {
      showConnection(false);
    }
  }

  function render() {
    const todo = state.items.filter((i) => !i.bought);
    const bought = state.items.filter((i) => i.bought);
    fillList($('todo'), todo, 'Nothing left to buy.');
    fillList($('bought'), bought, 'Nothing checked off yet.');
    $('todo-count').textContent = todo.length ? `(${todo.length})` : '';
    renderHistory();
    renderNames();
  }

  function fillList(container, items, emptyText) {
    container.replaceChildren();
    if (!items.length) {
      container.append(el('li', 'empty', emptyText));
      return;
    }
    for (const item of items) container.append(itemRow(item));
  }

  function itemRow(item) {
    const li = el('li', item.bought ? 'item is-bought' : 'item');

    const button = el('button', 'check');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(item.bought));
    button.setAttribute(
      'aria-label',
      `${item.bought ? 'Mark not bought' : 'Mark bought'}: ${item.name}`
    );
    button.textContent = item.bought ? '✓' : '';
    button.disabled = pending.has(item.id);
    button.addEventListener('click', () => toggle(item));

    const body = el('div', 'item-body');
    body.append(el('div', 'item-name', item.name));
    const meta = item.bought
      ? `Bought by ${item.updatedBy} · ${formatTime(item.updatedAt)}`
      : `Added by ${item.addedBy} · ${formatTime(item.addedAt)}`;
    body.append(el('div', 'item-meta', meta));

    li.append(button, body);
    return li;
  }

  function renderHistory() {
    const list = $('history');
    list.replaceChildren();
    if (!state.events.length) {
      list.append(el('li', 'empty', 'No changes yet.'));
      return;
    }
    for (const ev of [...state.events].reverse()) {
      const li = el('li', 'history-entry');
      const verb =
        ev.action === 'added' ? 'added' :
        ev.action === 'bought' ? 'marked bought' :
        'marked not bought';
      li.append(
        el('span', 'history-who', ev.by),
        document.createTextNode(` ${verb} `),
        el('span', 'history-item', `"${ev.itemName}"`)
      );
      const time = el('time', 'history-time', formatTime(ev.at));
      time.dateTime = ev.at;
      li.append(time);
      list.append(li);
    }
  }

  function renderNames() {
    const names = [...new Set(state.events.map((e) => e.by))].sort();
    const options = names.map((n) => {
      const option = el('option');
      option.value = n;
      return option;
    });
    $('names').replaceChildren(...options);
  }

  function applyIdentity() {
    const hasName = Boolean(name);
    $('name-gate').hidden = hasName;
    $('main').hidden = !hasName;
    $('who').textContent = hasName ? `Signed in as ${name}` : '';
    $('switch-name').hidden = !hasName;
  }

  async function toggle(item) {
    if (!name) return applyIdentity();
    if (pending.has(item.id)) return;
    pending.add(item.id);
    render(); // disable the button while the request is in flight
    try {
      const { ok, status, data } = await api(
        'POST',
        `/api/items/${encodeURIComponent(item.id)}/bought`,
        { bought: !item.bought, by: name, expectedVersion: item.version }
      );
      if (status === 409) {
        showStatus(data.error, true);
      } else if (!ok) {
        throw new Error(data.error || 'Could not update the item.');
      } else {
        showStatus('', false);
      }
      await refresh();
    } catch (err) {
      showStatus(err.message || 'Could not reach the list. Try again.', true);
    } finally {
      pending.delete(item.id);
      render();
    }
  }

  $('add-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('item-input');
    const text = input.value.trim();
    if (!text) return;
    if (!name) return applyIdentity();

    input.value = '';
    try {
      const { ok, data } = await api('POST', '/api/items', {
        name: text,
        by: name,
        id: newId(), // lets a retried request be recognised as a duplicate
      });
      if (!ok) throw new Error(data.error || 'Could not add the item.');
      showStatus('', false);
      await refresh();
    } catch (err) {
      input.value = text; // keep the text so nothing is lost
      showStatus(err.message || 'Could not reach the list. Try again.', true);
    }
  });

  $('name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const value = $('name-input').value.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!value) return;
    name = value;
    localStorage.setItem(NAME_KEY, value);
    applyIdentity();
    refresh();
  });

  $('switch-name').addEventListener('click', () => {
    $('name-input').value = name;
    $('name-gate').hidden = false;
    $('main').hidden = true;
    $('name-input').focus();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });

  applyIdentity();
  refresh();
  setInterval(refresh, POLL_MS);
})();
