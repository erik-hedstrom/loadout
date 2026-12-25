// Browser controller. Parsing, validation and edits run locally. Nothing is sent
// until the customer submits, and the server validates again.
import { COLUMNS, LIMITS } from '/shared/schema.js';
import { analyzeCsv } from '/shared/import.js';
import {
  applyEdit,
  applyServerErrors,
  canSubmit,
  isRowValid,
  removeRow,
  rowErrors,
  summarize,
  toPayload,
} from '/shared/rows.js';

const PAGE_SIZE = 100;

const $ = (id) => document.getElementById(id);
const els = {
  input: $('file-input'),
  resetBtn: $('reset-btn'),
  status: $('status'),
  fileError: $('file-error'),
  loading: $('loading-section'),
  preview: $('preview-section'),
  previewHeading: $('preview-heading'),
  summary: $('summary'),
  warnings: $('warnings'),
  filter: $('filter'),
  pageInfo: $('page-info'),
  prev: $('prev-page'),
  next: $('next-page'),
  headerRow: $('header-row'),
  tbody: $('rows'),
  submitHint: $('submit-hint'),
  submitError: $('submit-error'),
  submitBtn: $('submit-btn'),
  success: $('success-section'),
  successHeading: $('success-heading'),
  successText: $('success-text'),
  againBtn: $('again-btn'),
};

const state = {
  phase: 'idle', // idle | loading | preview | success
  fileName: '',
  rows: [],
  warnings: [],
  filter: 'all',
  page: 0,
  submitting: false,
  submitError: '',
};

function announce(message) {
  // Clear first so a repeated message is still announced.
  els.status.textContent = '';
  setTimeout(() => {
    els.status.textContent = message;
  }, 50);
}

function setPhase(phase) {
  state.phase = phase;
  els.loading.hidden = phase !== 'loading';
  els.preview.hidden = phase !== 'preview';
  els.success.hidden = phase !== 'success';
  els.resetBtn.hidden = phase !== 'preview';
  els.loading.setAttribute('aria-busy', String(phase === 'loading'));
}

function showFileErrors(messages) {
  els.fileError.replaceChildren();
  const heading = document.createElement('p');
  heading.textContent = 'This file cannot be used:';
  const list = document.createElement('ul');
  for (const message of messages) {
    const item = document.createElement('li');
    item.textContent = message;
    list.append(item);
  }
  els.fileError.append(heading, list);
  els.fileError.hidden = false;
  els.fileError.focus();
  announce(`This file cannot be used. ${messages.join(' ')}`);
}

function clearFileError() {
  els.fileError.hidden = true;
  els.fileError.replaceChildren();
}

function buildHeader() {
  const cells = [];
  const rowTh = document.createElement('th');
  rowTh.scope = 'col';
  rowTh.textContent = 'Row';
  cells.push(rowTh);
  for (const col of COLUMNS) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = col.required ? `${col.label} (required)` : col.label;
    cells.push(th);
  }
  const actions = document.createElement('th');
  actions.scope = 'col';
  actions.textContent = 'Actions';
  cells.push(actions);
  els.headerRow.replaceChildren(...cells);
}

async function handleFile(file) {
  clearFileError();
  if (!file) return;

  const problem = fileProblem(file);
  if (problem) {
    els.input.value = '';
    showFileErrors([problem]);
    return;
  }

  setPhase('loading');
  announce('Reading your file.');
  try {
    const text = await file.text();
    const result = analyzeCsv(text);
    if (!result.ok) {
      els.input.value = '';
      setPhase('idle');
      showFileErrors(result.fileErrors);
      return;
    }
    state.fileName = file.name;
    state.rows = result.rows;
    state.warnings = result.warnings;
    state.filter = 'all';
    state.page = 0;
    state.submitError = '';
    els.filter.value = 'all';
    setPhase('preview');
    render();
    els.previewHeading.focus();
    const s = summarize(state.rows);
    announce(`File checked. ${s.total} rows, ${s.valid} valid, ${s.invalid} with errors.`);
  } catch {
    els.input.value = '';
    setPhase('idle');
    showFileErrors(['The file could not be read. Save it again as a UTF-8 CSV and retry.']);
  }
}

function fileProblem(file) {
  if (!/\.csv$/i.test(file.name)) return 'Choose a file with a .csv extension.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > LIMITS.maxFileBytes) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `The file is ${mb} MB. The limit is 2 MB. Split it into smaller files.`;
  }
  return null;
}

function visibleRows() {
  return state.filter === 'errors' ? state.rows.filter((row) => !isRowValid(row)) : state.rows;
}

function render() {
  const visible = visibleRows();
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  state.page = Math.min(state.page, pages - 1);
  const start = state.page * PAGE_SIZE;
  const slice = visible.slice(start, start + PAGE_SIZE);

  els.tbody.replaceChildren(...slice.map(buildRow));
  els.pageInfo.textContent = visible.length
    ? `Showing rows ${start + 1} to ${start + slice.length} of ${visible.length}`
    : 'No rows to show';
  els.prev.disabled = state.page === 0;
  els.next.disabled = state.page >= pages - 1;

  els.warnings.hidden = state.warnings.length === 0;
  els.warnings.textContent = state.warnings.join(' ');
  renderSummary();
  updateSubmit();
}

function renderSummary() {
  const s = summarize(state.rows);
  els.summary.textContent = `${state.fileName}: ${s.total} rows, ${s.valid} valid, ${s.invalid} with errors.`;
}

function updateSubmit() {
  const s = summarize(state.rows);
  const ok = canSubmit(state.rows);
  const busy = state.submitting;

  els.submitBtn.setAttribute('aria-disabled', String(!ok || busy));
  els.submitBtn.textContent = busy ? 'Submitting…' : `Submit ${s.total} ${s.total === 1 ? 'row' : 'rows'}`;

  if (s.total === 0) {
    els.submitHint.textContent = 'No rows are left. Start over or choose another file.';
  } else if (ok) {
    els.submitHint.textContent = 'All rows are valid. Submitting sends them to the server, which checks them again.';
  } else {
    els.submitHint.textContent =
      `Fix ${s.invalid} ${s.invalid === 1 ? 'row' : 'rows'} before submitting. Every row must be valid.`;
  }

  els.submitError.textContent = state.submitError;
  els.submitError.hidden = !state.submitError;
}

function buildRow(row) {
  const tr = document.createElement('tr');
  tr.dataset.rowId = String(row.id);

  const th = document.createElement('th');
  th.scope = 'row';
  th.className = 'row-label';
  th.append(`Row ${row.id}`, ' ');
  const line = document.createElement('small');
  line.textContent = `(line ${row.line})`;
  const badge = document.createElement('span');
  badge.className = 'badge';
  th.append(line, document.createElement('br'), badge);
  tr.append(th);

  for (const col of COLUMNS) {
    tr.append(buildCell(row, col));
  }

  const actions = document.createElement('td');
  actions.className = 'actions';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'secondary';
  remove.dataset.removeId = String(row.id);
  remove.textContent = `Remove row ${row.id}`;
  actions.append(remove);
  tr.append(actions);

  updateRowMeta(tr, row);
  return tr;
}

function buildCell(row, col) {
  const td = document.createElement('td');
  td.dataset.field = col.name;

  const input = document.createElement('input');
  input.type = 'text';
  input.id = `cell-${row.id}-${col.name}`;
  input.value = row.values[col.name] ?? '';
  input.dataset.rowId = String(row.id);
  input.dataset.field = col.name;
  input.setAttribute('aria-label', `Row ${row.id}, ${col.label}`);
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (col.type === 'integer') input.inputMode = 'numeric';
  if (col.type === 'money') input.inputMode = 'decimal';
  input.addEventListener('change', onCellChange);

  td.append(input);
  updateCell(td, row, col);
  return td;
}

function updateRowMeta(tr, row) {
  const valid = isRowValid(row);
  tr.classList.toggle('has-error', !valid);

  const badge = tr.querySelector('.badge');
  badge.textContent = valid ? 'Valid' : 'Needs fix';
  badge.className = `badge ${valid ? 'ok' : 'bad'}`;

  const rowMessage = rowErrors(row)._row;
  let rowErr = tr.querySelector('.row-error');
  if (rowMessage) {
    if (!rowErr) {
      rowErr = document.createElement('span');
      rowErr.className = 'row-error';
      tr.querySelector('td.actions').prepend(rowErr);
    }
    rowErr.id = `row-err-${row.id}`;
    rowErr.textContent = `Error: ${rowMessage}`;
    tr.querySelector('td.actions button').setAttribute('aria-describedby', rowErr.id);
  } else if (rowErr) {
    rowErr.remove();
    tr.querySelector('td.actions button').removeAttribute('aria-describedby');
  }
}

function updateCell(td, row, col) {
  const input = td.querySelector('input');
  const message = rowErrors(row)[col.name];
  let msg = td.querySelector('.field-error');

  if (message) {
    const id = `err-${row.id}-${col.name}`;
    if (!msg) {
      msg = document.createElement('span');
      msg.className = 'field-error';
      td.append(msg);
    }
    msg.id = id;
    msg.textContent = `Error: ${message}`;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', id);
    input.classList.add('invalid');
  } else {
    if (msg) msg.remove();
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    input.classList.remove('invalid');
  }
}

function onCellChange(event) {
  const input = event.currentTarget;
  const id = Number(input.dataset.rowId);
  const field = input.dataset.field;

  state.rows = applyEdit(state.rows, id, field, input.value);
  state.submitError = '';

  // Update this row in place so keyboard focus stays where the customer is typing.
  const row = state.rows.find((r) => r.id === id);
  const tr = input.closest('tr');
  updateRowMeta(tr, row);
  for (const td of tr.querySelectorAll('td[data-field]')) {
    updateCell(td, row, COLUMNS.find((c) => c.name === td.dataset.field));
  }

  renderSummary();
  updateSubmit();
  const s = summarize(state.rows);
  announce(
    `Row ${id} ${isRowValid(row) ? 'is valid' : 'still has errors'}. ` +
      `${s.invalid} ${s.invalid === 1 ? 'row needs' : 'rows need'} fixes.`,
  );
}

els.tbody.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-remove-id]');
  if (!button) return;
  const id = Number(button.dataset.removeId);
  state.rows = removeRow(state.rows, id);
  state.submitError = '';
  render();
  els.previewHeading.focus();
  announce(`Row ${id} removed. ${state.rows.length} rows remain.`);
});

// Rows fixed in "errors only" view stay visible until focus leaves the table.
els.tbody.addEventListener('focusout', (event) => {
  if (state.filter === 'errors' && !els.tbody.contains(event.relatedTarget)) render();
});

els.filter.addEventListener('change', () => {
  state.filter = els.filter.value;
  state.page = 0;
  render();
});
els.prev.addEventListener('click', () => {
  state.page -= 1;
  render();
});
els.next.addEventListener('click', () => {
  state.page += 1;
  render();
});

function focusFirstInvalid() {
  const target =
    els.tbody.querySelector('[aria-invalid="true"]') ?? els.tbody.querySelector('tr.has-error button');
  target?.focus();
}

async function submit() {
  if (state.submitting || state.phase !== 'preview') return;

  if (state.rows.length === 0) {
    state.submitError = 'There are no rows to submit. Start over or choose another file.';
    updateSubmit();
    announce(state.submitError);
    return;
  }

  if (!canSubmit(state.rows)) {
    // Blocked: take the customer to the first invalid row, not a silent no-op.
    state.filter = 'errors';
    els.filter.value = 'errors';
    state.page = 0;
    render();
    const s = summarize(state.rows);
    state.submitError = `Fix ${s.invalid} ${s.invalid === 1 ? 'row' : 'rows'} before submitting.`;
    renderSummary();
    updateSubmit();
    focusFirstInvalid();
    announce(state.submitError);
    return;
  }

  const payload = toPayload(state.rows);
  state.submitting = true;
  state.submitError = '';
  updateSubmit();
  announce('Submitting rows.');

  try {
    const res = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload.body),
    });

    if (res.status === 201) {
      const data = await res.json();
      showSuccess(data);
      return;
    }

    if (res.status === 422) {
      const data = await res.json();
      handleRejection(payload.ids, data.errors ?? []);
      return;
    }

    state.submitError =
      res.status === 413
        ? 'The submission is too large. Remove some rows and try again.'
        : `The server could not accept the submission (HTTP ${res.status}). Your corrections are kept. Try again.`;
  } catch {
    state.submitError = 'Network problem: the submission was not sent. Your corrections are kept. Try again.';
  } finally {
    state.submitting = false;
    if (state.phase === 'preview') {
      updateSubmit();
      if (state.submitError) announce(state.submitError);
    }
  }
}

function handleRejection(ids, errors) {
  state.rows = applyServerErrors(state.rows, ids, errors);
  const unmapped = errors.filter((e) => ids[e.index] === undefined);
  const s = summarize(state.rows);

  state.submitError = unmapped.length
    ? `The server rejected the submission: ${unmapped.map((e) => e.message).join(' ')}`
    : `The server rejected ${s.invalid} ${s.invalid === 1 ? 'row' : 'rows'}. Correct the highlighted fields and submit again.`;

  state.filter = 'errors';
  els.filter.value = 'errors';
  state.page = 0;
  render();
  focusFirstInvalid();
}

function showSuccess(data) {
  const name = state.fileName;
  state.rows = [];
  state.warnings = [];
  state.submitError = '';
  els.tbody.replaceChildren();
  setPhase('success');
  els.successText.textContent = `${data.rowCount} ${data.rowCount === 1 ? 'row' : 'rows'} from ${name} were submitted. Reference: ${data.id}.`;
  els.successHeading.focus();
  announce('Submitted.');
}

function reset() {
  state.rows = [];
  state.warnings = [];
  state.fileName = '';
  state.filter = 'all';
  state.page = 0;
  state.submitError = '';
  els.input.value = '';
  els.filter.value = 'all';
  els.tbody.replaceChildren();
  clearFileError();
  setPhase('idle');
  els.input.focus();
  announce('Ready for a new file.');
}

els.input.addEventListener('change', () => handleFile(els.input.files[0]));
els.resetBtn.addEventListener('click', reset);
els.againBtn.addEventListener('click', reset);
els.submitBtn.addEventListener('click', submit);

buildHeader();
setPhase('idle');
