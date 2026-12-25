// public/app.js
// Upload -> check (in a worker) -> preview & correct -> submit.
// States: idle | loading | fatal | ready | submitting | failed | submitted.
// All CSV content is written with textContent / value, never innerHTML.
import { COLUMNS, LIMITS, rowHasErrors, rowsToCsv, validateRow } from '/shared/schema.js';

const PAGE_SIZE = 50;
const MAX_LISTED_ERRORS = 200;

const $ = (id) => document.getElementById(id);

const els = {
  main: $('main'),
  file: $('csv-file'),
  status: $('status'),
  fatalSection: $('fatal-section'),
  fatalHeading: $('fatal-heading'),
  fatalList: $('fatal-list'),
  previewSection: $('preview-section'),
  previewHeading: $('preview-heading'),
  summary: $('summary'),
  ignoredNote: $('ignored-note'),
  errorHeading: $('error-heading'),
  errorCount: $('error-count'),
  errorList: $('error-list'),
  onlyErrors: $('only-errors'),
  prev: $('prev-page'),
  next: $('next-page'),
  pageInfo: $('page-info'),
  headRow: $('head-row'),
  rows: $('rows'),
  submitSection: $('submit-section'),
  submitBtn: $('submit-btn'),
  submitHelp: $('submit-help'),
  submitMessage: $('submit-message'),
  resultSection: $('result-section'),
  resultHeading: $('result-heading'),
  resultText: $('result-text'),
  reset: $('reset-btn'),
};

const state = {
  status: 'idle',
  rows: [],
  fatal: [],
  page: 0,
  onlyErrors: false,
  requestId: 0,
};

/* ---------- small DOM helper: never parses strings as HTML ---------- */

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...children.map((child) => (child instanceof Node ? child : document.createTextNode(String(child)))));
  return node;
}

/* ---------- checking the file in a worker ---------- */

const worker = new Worker('/parse-worker.js', { type: 'module' });
const pending = new Map();

worker.addEventListener('message', ({ data }) => {
  const request = pending.get(data.id);
  if (!request) return;
  pending.delete(data.id);
  if (data.error) request.reject(new Error(data.error));
  else request.resolve(data.result);
});

worker.addEventListener('error', () => {
  for (const request of pending.values()) {
    request.reject(new Error('The file checker stopped unexpectedly. Reload the page and try again.'));
  }
  pending.clear();
});

function checkInWorker(id, buffer) {
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, buffer }, [buffer]);
  });
}

/* ---------- file selection ---------- */

els.file.addEventListener('change', async () => {
  const file = els.file.files[0];
  clearState();
  if (!file) {
    render();
    return;
  }

  const requestId = state.requestId;
  if (file.size > LIMITS.maxFileBytes) {
    showFatal([{ message: `This file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB.` }]);
    return;
  }

  setLoading(`Checking ${file.name}…`);
  try {
    const buffer = await file.arrayBuffer();
    if (requestId !== state.requestId) return;
    const result = await checkInWorker(requestId, buffer);
    if (requestId !== state.requestId) return;
    applyResult(result);
  } catch (error) {
    if (requestId === state.requestId) showFatal([{ message: error.message }]);
  }
});

function setLoading(message) {
  state.status = 'loading';
  els.status.textContent = message;
  render();
}

function applyResult({ fatal, ignored, rows }) {
  if (fatal.length > 0) {
    showFatal(fatal);
    return;
  }
  state.rows = rows;
  state.status = 'ready';
  els.status.textContent = `Checked ${rows.length.toLocaleString()} rows.`;
  if (ignored.length > 0) {
    els.ignoredNote.textContent = `These columns are not used and will be ignored: ${ignored.join(', ')}.`;
    els.ignoredNote.hidden = false;
  }
  render();
  els.previewHeading.focus();
}

function showFatal(list) {
  state.status = 'fatal';
  state.fatal = list;
  els.status.textContent = 'This file cannot be previewed. See the reasons below.';
  render();
  els.fatalHeading.focus();
}

function clearState() {
  state.requestId++;
  state.status = 'idle';
  state.rows = [];
  state.fatal = [];
  state.page = 0;
  state.onlyErrors = false;
  els.onlyErrors.checked = false;
  els.ignoredNote.hidden = true;
  els.ignoredNote.textContent = '';
  els.status.textContent = '';
  els.submitMessage.textContent = '';
}

/* ---------- rendering ---------- */

function render() {
  const { status } = state;
  const showPreview = status === 'ready' || status === 'submitting' || status === 'failed';
  els.main.setAttribute('aria-busy', String(status === 'loading' || status === 'submitting'));
  els.fatalSection.hidden = status !== 'fatal';
  els.previewSection.hidden = !showPreview;
  els.submitSection.hidden = !showPreview;
  els.resultSection.hidden = status !== 'submitted';

  if (status === 'fatal') renderFatal();
  if (showPreview) {
    buildHeader();
    renderTable();
    refreshErrorList();
    updateSummary();
  }
}

function renderFatal() {
  els.fatalList.replaceChildren(
    ...state.fatal.map((item) => el('li', null, item.line ? `Line ${item.line}: ${item.message}` : item.message)),
  );
}

function buildHeader() {
  els.headRow.replaceChildren(
    el('th', { scope: 'col' }, 'Row'),
    ...COLUMNS.map((column) => el('th', { scope: 'col' }, column.required ? column.label : `${column.label} (optional)`)),
  );
}

function visibleRows() {
  return state.onlyErrors ? state.rows.filter(rowHasErrors) : state.rows;
}

function renderTable() {
  const visible = visibleRows();
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  state.page = Math.min(state.page, pageCount - 1);
  const start = state.page * PAGE_SIZE;

  els.rows.replaceChildren(...visible.slice(start, start + PAGE_SIZE).map(renderRow));
  els.pageInfo.textContent =
    visible.length === 0
      ? 'No rows to show'
      : `Page ${state.page + 1} of ${pageCount} (${visible.length.toLocaleString()} rows)`;
  els.prev.disabled = state.page === 0;
  els.next.disabled = state.page >= pageCount - 1;
}

function renderRow(row) {
  const tr = el('tr');
  tr.append(el('th', { scope: 'row' }, `Row ${row.number}`, el('span', { class: 'muted' }, ` (file line ${row.line})`)));

  COLUMNS.forEach((column, c) => {
    const input = el('input', {
      type: 'text',
      id: `cell-${row.number}-${c}`,
      name: column.key,
      class: 'cell-input',
      autocomplete: 'off',
      spellcheck: 'false',
      inputmode: column.key === 'quantity' ? 'numeric' : null,
      'aria-label': `Row ${row.number}, ${column.label}`,
      'data-row': row.number,
      'data-col': c,
    });
    input.value = row.values[c];
    const message = el('span', { id: `err-${row.number}-${c}`, class: 'field-error' });
    tr.append(el('td', null, input, message));
    applyCellState(row, c, input, message);
  });
  return tr;
}

function applyCellState(row, c, input, message) {
  const error = row.errors[c];
  input.setAttribute('aria-invalid', error ? 'true' : 'false');
  if (error) input.setAttribute('aria-describedby', message.id);
  else input.removeAttribute('aria-describedby');
  message.textContent = error ? `Error: ${error}` : '';
  input.closest('tr')?.classList.toggle('has-error', rowHasErrors(row));
}

function refreshErrorList() {
  const items = [];
  let total = 0;
  for (const row of state.rows) {
    row.errors.forEach((message, c) => {
      if (!message) return;
      total++;
      if (items.length < MAX_LISTED_ERRORS) {
        items.push(
          el('li', null, el('a', { href: `#cell-${row.number}-${c}`, 'data-row': row.number, 'data-col': c },
            `Row ${row.number}, ${COLUMNS[c].label}: ${message}`)),
        );
      }
    });
  }
  els.errorList.replaceChildren(...items);
  if (total === 0) {
    els.errorCount.textContent = 'No errors.';
  } else {
    const shown = total > items.length ? `; showing the first ${items.length}` : '';
    els.errorCount.textContent = `${total.toLocaleString()} ${total === 1 ? 'error' : 'errors'}${shown}.`;
  }
}

function updateSummary() {
  const total = state.rows.length;
  const invalid = state.rows.filter(rowHasErrors).length;
  els.summary.textContent =
    `${total.toLocaleString()} rows: ${(total - invalid).toLocaleString()} valid, ${invalid.toLocaleString()} with errors.`;

  const blocked = submitBlockReason();
  els.submitBtn.textContent = `Submit ${total.toLocaleString()} ${total === 1 ? 'row' : 'rows'}`;
  els.submitBtn.setAttribute('aria-disabled', String(blocked !== null));
  els.submitHelp.textContent = blocked ?? 'All rows are valid. Submit to save them.';
}

function submitBlockReason() {
  if (state.status === 'submitting') return 'Submission in progress.';
  if (state.rows.length === 0) return 'Choose a file first.';
  const invalid = state.rows.filter(rowHasErrors).length;
  if (invalid > 0) {
    return `Fix ${invalid.toLocaleString()} ${invalid === 1 ? 'row' : 'rows'} with errors before you submit. Every row must be valid.`;
  }
  return null;
}

/* ---------- editing ---------- */

els.rows.addEventListener('input', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const row = state.rows[Number(input.dataset.row) - 1];
  const c = Number(input.dataset.col);
  row.values[c] = input.value;
  row.errors = validateRow(row.values);
  applyCellState(row, c, input, input.nextElementSibling);
  updateSummary();
});

// The error list is refreshed on commit (change/blur) so it does not rebuild
// on every keystroke and steal focus from the cell being edited.
els.rows.addEventListener('change', refreshErrorList);

els.errorList.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-row]');
  if (!link) return;
  event.preventDefault();
  const row = Number(link.dataset.row);
  const c = Number(link.dataset.col);

  if (state.onlyErrors && !rowHasErrors(state.rows[row - 1])) {
    state.onlyErrors = false;
    els.onlyErrors.checked = false;
  }
  const index = visibleRows().findIndex((r) => r.number === row);
  if (index < 0) return;
  state.page = Math.floor(index / PAGE_SIZE);
  renderTable();

  const input = $(`cell-${row}-${c}`);
  input?.focus();
  input?.scrollIntoView({ block: 'center' });
});

els.onlyErrors.addEventListener('change', () => {
  state.onlyErrors = els.onlyErrors.checked;
  state.page = 0;
  renderTable();
});

// Keep focus on the pager button that was pressed. If it becomes disabled at
// the end of the range, move focus to its partner so focus is not lost.
function changePage(source, other, delta) {
  state.page = Math.max(0, state.page + delta);
  renderTable();
  (source.disabled ? other : source).focus();
}

els.prev.addEventListener('click', () => changePage(els.prev, els.next, -1));
els.next.addEventListener('click', () => changePage(els.next, els.prev, 1));

/* ---------- submission ---------- */

els.submitBtn.addEventListener('click', submit);

async function submit() {
  const blocked = submitBlockReason();
  if (blocked) {
    els.submitMessage.textContent = blocked;
    if (state.rows.some(rowHasErrors)) els.errorHeading.focus();
    return;
  }

  const body = rowsToCsv(state.rows);
  if (new TextEncoder().encode(body).byteLength > LIMITS.maxFileBytes) {
    els.submitMessage.textContent = 'The edited file is larger than the 5 MB limit. Shorten some values and try again.';
    return;
  }

  state.status = 'submitting';
  els.submitMessage.textContent = '';
  els.status.textContent = 'Submitting…';
  render();

  try {
    const response = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
      body,
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 201) finishSuccess(data);
    else if (response.status === 422) finishRejected(data);
    else finishFailure(messageForStatus(response.status, data));
  } catch {
    finishFailure('Could not reach the server. Your edits are still here. Check your connection and try again.');
  }
}

function finishSuccess(data) {
  state.status = 'submitted';
  els.status.textContent = 'Submission received.';
  els.resultText.textContent =
    `${data.rowCount.toLocaleString()} rows were received and saved. Reference: ${data.id}.`;
  render();
  els.resultHeading.focus();
}

function finishRejected(data) {
  const rowErrors = data.errors?.rows ?? [];
  const fatal = data.errors?.fatal ?? [];
  for (const { row, column, message } of rowErrors) {
    const index = COLUMNS.findIndex((c) => c.key === column);
    const target = state.rows[row - 1];
    if (target && index >= 0) target.errors[index] = message;
  }
  state.status = 'failed';
  els.submitMessage.textContent = fatal.length > 0
    ? `The server did not accept this file: ${fatal.map((item) => item.message).join(' ')}`
    : `The server rejected ${rowErrors.length} ${rowErrors.length === 1 ? 'value' : 'values'}. They are now marked in the table. Correct them and submit again.`;
  render();
  els.errorHeading.focus();
}

function finishFailure(message) {
  state.status = 'failed';
  els.status.textContent = '';
  els.submitMessage.textContent = message;
  render();
}

function messageForStatus(status, data) {
  if (status === 413) return 'This file is larger than the 5 MB limit.';
  if (status === 415) return 'The upload was sent in the wrong format. Reload the page and try again.';
  if (status === 400 && data.message) return data.message;
  return 'The server could not save your submission. Your edits are still here. Try again.';
}

/* ---------- reset ---------- */

els.reset.addEventListener('click', () => {
  clearState();
  els.file.value = '';
  render();
  els.file.focus();
});

render();
