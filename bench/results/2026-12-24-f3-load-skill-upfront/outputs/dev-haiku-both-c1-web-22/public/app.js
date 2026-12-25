// Browser flow: choose file -> size check -> read as UTF-8 -> parse and validate locally
// -> preview and edit -> submit. The server re-validates everything on submit.
import { analyzeCsv, normalizeRowValues, validateValues, COLUMNS, LIMITS } from '/shared/schema.js';

const PAGE_SIZE = 50;
const MAX_SUMMARY_ITEMS = 200;
const SUBMIT_TIMEOUT_MS = 30000;
const SERVER_ROW = '_row'; // key for server errors that are not tied to one column

const byId = (id) => document.getElementById(id);
const dom = {
  fileInput: byId('file-input'),
  loading: byId('loading'),
  fileError: byId('file-error'),
  previewSection: byId('preview-section'),
  previewHeading: byId('step2'),
  summary: byId('summary'),
  fileNotes: byId('file-notes'),
  errorSummary: byId('error-summary'),
  errorHeading: byId('error-heading'),
  errorList: byId('error-list'),
  onlyErrors: byId('only-errors'),
  tableRegion: byId('table-region'),
  previewHead: byId('preview-head'),
  previewBody: byId('preview-body'),
  prev: byId('prev'),
  next: byId('next'),
  pageInfo: byId('page-info'),
  submit: byId('submit'),
  submitHint: byId('submit-hint'),
  submitError: byId('submit-error'),
  resultSection: byId('result-section'),
  resultHeading: byId('result-heading'),
  resultText: byId('result-text'),
  reset: byId('reset'),
  live: byId('live'),
};

class FileError extends Error {}

// phase: idle | loading | ready | submitting | done
let state = freshState();

function freshState() {
  return { phase: 'idle', rows: [], ignored: [], page: 0, onlyErrors: false, submitError: '', fileName: '' };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const labelOf = (key) => COLUMNS.find((column) => column.key === key).label;
const megabytes = (bytes) => (bytes / (1024 * 1024)).toFixed(1);
const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));
const rowElement = (index) => dom.previewBody.querySelector(`tr[data-index="${index}"]`);

function announce(text) {
  dom.live.textContent = text;
}

// ---- validity -------------------------------------------------------------

function fieldMessage(row, key) {
  return row.cellErrors[key] || row.serverErrors[key] || '';
}

// Every message for a row. key is null for row-level messages.
function rowMessages(row) {
  const messages = [];
  if (row.blocker) messages.push({ key: null, message: row.blocker });
  for (const message of row.problems) messages.push({ key: null, message });
  if (row.serverErrors[SERVER_ROW]) messages.push({ key: null, message: row.serverErrors[SERVER_ROW] });
  for (const column of COLUMNS) {
    const message = fieldMessage(row, column.key);
    if (message) messages.push({ key: column.key, message });
  }
  return messages;
}

const isValid = (row) => rowMessages(row).length === 0;
const countInvalid = () => state.rows.reduce((total, row) => total + (isValid(row) ? 0 : 1), 0);
const canSubmit = () => state.phase === 'ready' && state.rows.length > 0 && countInvalid() === 0;

function visibleIndexes() {
  const indexes = [];
  state.rows.forEach((row, index) => {
    if (!state.onlyErrors || !isValid(row)) indexes.push(index);
  });
  return indexes;
}

// ---- rendering --------------------------------------------------------------

function buildHead() {
  const tr = document.createElement('tr');
  for (const text of ['Line', ...COLUMNS.map((column) => column.label), 'Status']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    tr.append(th);
  }
  dom.previewHead.replaceChildren(tr);
}

// Updates messages, aria-invalid and status in place. Never replaces the row, so focus stays
// in the input the customer is typing in.
function fillRow(tr, index) {
  const row = state.rows[index];
  const valid = isValid(row);
  tr.classList.toggle('invalid', !valid);

  for (const column of COLUMNS) {
    const message = fieldMessage(row, column.key);
    const input = tr.querySelector(`input[data-key="${column.key}"]`);
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
    tr.querySelector(`[data-error="${column.key}"]`).textContent = message;
  }

  const messages = rowMessages(row);
  const status = tr.querySelector('.status');
  status.replaceChildren();
  const label = document.createElement('span');
  label.className = valid ? 'ok' : 'bad';
  label.textContent = valid ? 'OK' : plural(messages.length, 'problem');
  status.append(label);

  const rowLevel = messages.filter((message) => message.key === null);
  if (rowLevel.length > 0) {
    const list = document.createElement('ul');
    list.className = 'row-messages';
    for (const { message } of rowLevel) {
      const item = document.createElement('li');
      item.textContent = message;
      list.append(item);
    }
    status.append(list);
  }
}

function renderRow(index) {
  const row = state.rows[index];
  const tr = document.createElement('tr');
  tr.dataset.index = String(index);
  tr.tabIndex = -1;

  const lineHeader = document.createElement('th');
  lineHeader.scope = 'row';
  lineHeader.textContent = String(row.line);
  tr.append(lineHeader);

  for (const column of COLUMNS) {
    const cell = document.createElement('td');
    if (row.blocker) {
      cell.textContent = row.values[column.key];
    } else {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'cell';
      input.id = `cell-${index}-${column.key}`;
      input.name = column.key;
      input.value = row.values[column.key];
      input.dataset.key = column.key;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', `${column.label}, line ${row.line}`);
      input.setAttribute('aria-describedby', `err-${index}-${column.key}`);
      if (column.type === 'integer') input.inputMode = 'numeric';
      if (column.type === 'decimal') input.inputMode = 'decimal';
      cell.append(input);
    }
    const message = document.createElement('span');
    message.className = 'field-error';
    message.id = `err-${index}-${column.key}`;
    message.dataset.error = column.key;
    cell.append(message);
    tr.append(cell);
  }

  const status = document.createElement('td');
  status.className = 'status';
  tr.append(status);
  fillRow(tr, index);
  return tr;
}

function renderPage() {
  const indexes = visibleIndexes();
  const pages = Math.max(1, Math.ceil(indexes.length / PAGE_SIZE));
  state.page = Math.min(state.page, pages - 1);
  const start = state.page * PAGE_SIZE;
  const slice = indexes.slice(start, start + PAGE_SIZE);

  if (slice.length === 0) {
    const tr = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = COLUMNS.length + 2;
    cell.textContent = 'No rows to show.';
    tr.append(cell);
    dom.previewBody.replaceChildren(tr);
  } else {
    dom.previewBody.replaceChildren(...slice.map((index) => renderRow(index)));
  }

  dom.pageInfo.textContent =
    indexes.length === 0
      ? ''
      : `Page ${state.page + 1} of ${pages}. Showing ${slice.length} of ${indexes.length} rows.`;
  dom.prev.disabled = state.page === 0;
  dom.next.disabled = state.page >= pages - 1;
}

function renderErrorSummary() {
  const items = [];
  state.rows.forEach((row, index) => {
    for (const { key, message } of rowMessages(row)) {
      items.push({
        index,
        key,
        text: key ? `Line ${row.line}, ${labelOf(key)}: ${message}` : `Line ${row.line}: ${message}`,
      });
    }
  });

  dom.errorList.replaceChildren();
  for (const item of items.slice(0, MAX_SUMMARY_ITEMS)) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-button';
    button.textContent = item.text;
    button.dataset.index = String(item.index);
    if (item.key) button.dataset.key = item.key;
    li.append(button);
    dom.errorList.append(li);
  }
  if (items.length > MAX_SUMMARY_ITEMS) {
    const li = document.createElement('li');
    li.textContent = `${items.length - MAX_SUMMARY_ITEMS} more. Use "Show only rows with errors" to browse them.`;
    dom.errorList.append(li);
  }

  const invalid = countInvalid();
  dom.errorSummary.hidden = invalid === 0;
  dom.errorHeading.textContent = `${plural(invalid, 'row')} need correction`;
}

function updateSubmit() {
  const total = state.rows.length;
  const invalid = countInvalid();
  const ready = canSubmit();
  const submitting = state.phase === 'submitting';

  // aria-disabled during submission keeps focus on the button; disabled only when blocked.
  dom.submit.disabled = !ready && !submitting;
  dom.submit.setAttribute('aria-disabled', String(!ready || submitting));
  dom.submit.textContent = submitting ? 'Submitting…' : `Submit ${plural(total, 'row')}`;

  if (submitting) {
    dom.submitHint.textContent = 'Sending rows to the server.';
  } else if (invalid > 0) {
    dom.submitHint.textContent = `Fix ${plural(invalid, 'row')} to submit. Every row must be valid before submission.`;
  } else if (total > 0) {
    dom.submitHint.textContent = `All ${plural(total, 'row')} are valid. Submitting sends every row.`;
  } else {
    dom.submitHint.textContent = '';
  }
}

function refreshSummary() {
  const total = state.rows.length;
  const invalid = countInvalid();
  dom.summary.textContent = `${plural(total, 'row')}: ${total - invalid} valid, ${invalid} need correction.`;
  renderErrorSummary();
  updateSubmit();
}

function renderSubmitError() {
  dom.submitError.textContent = state.submitError;
  dom.submitError.hidden = !state.submitError;
}

function showFileErrors(messages) {
  dom.fileError.replaceChildren();
  const list = document.createElement('ul');
  for (const message of messages) {
    const item = document.createElement('li');
    item.textContent = message;
    list.append(item);
  }
  dom.fileError.append(list);
  dom.fileError.hidden = false;
  dom.fileInput.setAttribute('aria-invalid', 'true');
  dom.fileError.focus();
}

function setPhase(phase) {
  state.phase = phase;
  dom.loading.hidden = phase !== 'loading';
  dom.fileInput.disabled = phase === 'loading' || phase === 'submitting';
  dom.previewSection.setAttribute('aria-busy', String(phase === 'submitting'));
  updateSubmit();
}

function resetView() {
  state = freshState();
  dom.previewSection.hidden = true;
  dom.resultSection.hidden = true;
  dom.fileError.hidden = true;
  dom.fileError.replaceChildren();
  dom.fileInput.removeAttribute('aria-invalid');
  dom.submitError.hidden = true;
  dom.submitError.textContent = '';
  dom.errorSummary.hidden = true;
  dom.previewBody.replaceChildren();
  dom.fileNotes.textContent = '';
  setPhase('idle');
}

function showPreview() {
  dom.fileError.hidden = true;
  dom.fileInput.removeAttribute('aria-invalid');
  dom.onlyErrors.checked = false;
  dom.previewSection.hidden = false;
  dom.fileNotes.textContent = state.ignored.length
    ? `Ignored columns (not submitted): ${state.ignored.join(', ')}.`
    : '';
  setPhase('ready');
  renderPage();
  refreshSummary();
  announce(
    `${state.fileName} loaded: ${plural(state.rows.length, 'row')}, ${countInvalid()} need correction.`,
  );
  dom.previewHeading.focus();
}

function showSuccess(data) {
  dom.previewSection.hidden = true;
  dom.resultSection.hidden = false;
  const count = data.rowCount ?? state.rows.length;
  dom.resultText.textContent = `Submitted ${plural(count, 'row')}. Reference: ${data.id}.`;
  setPhase('done');
  dom.resultHeading.focus();
}

// ---- file handling ----------------------------------------------------------

function checkFileMeta(file) {
  if (!/\.csv$/i.test(file.name)) return 'Choose a file with the .csv extension.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > LIMITS.maxFileBytes) {
    return `The file is ${megabytes(file.size)} MB. The limit is ${megabytes(LIMITS.maxFileBytes)} MB.`;
  }
  return null;
}

async function readUtf8(file) {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new FileError('The file is not UTF-8 text. Save it as "CSV UTF-8" and try again.');
  }
}

async function handleFile(file) {
  resetView();
  const problem = checkFileMeta(file);
  if (problem) {
    showFileErrors([problem]);
    return;
  }

  setPhase('loading');
  try {
    await nextTick(); // let the loading message paint before parsing blocks the page
    const analysis = analyzeCsv(await readUtf8(file));
    if (analysis.fileProblems.length > 0) {
      setPhase('idle');
      showFileErrors(analysis.fileProblems);
      return;
    }
    state = {
      ...freshState(),
      phase: 'ready',
      rows: analysis.rows,
      ignored: analysis.ignored,
      fileName: file.name,
    };
    showPreview();
  } catch (error) {
    setPhase('idle');
    showFileErrors([error instanceof FileError ? error.message : 'The file could not be read. Try again.']);
  }
}

// ---- editing ----------------------------------------------------------------

function onCellInput(event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.key) return;

  const tr = input.closest('tr');
  const index = Number(tr.dataset.index);
  const row = state.rows[index];
  const wasValid = isValid(row);

  row.values[input.dataset.key] = input.value;
  // The stored text changed, so parser warnings and server results are stale. Revalidate locally.
  row.problems = [];
  row.serverErrors = {};
  row.cellErrors = validateValues(row.values);

  fillRow(tr, index);
  const nowValid = isValid(row);
  if (wasValid !== nowValid) {
    announce(nowValid ? `Line ${row.line} is valid.` : `Line ${row.line} has ${plural(rowMessages(row).length, 'problem')}.`);
  }
  refreshSummary();
}

function goTo(index, key) {
  const position = visibleIndexes().indexOf(index);
  if (position < 0) return;
  state.page = Math.floor(position / PAGE_SIZE);
  renderPage();
  const cell = key ? byId(`cell-${index}-${key}`) : null;
  const target = cell || rowElement(index);
  if (target) {
    target.focus();
    target.scrollIntoView({ block: 'center' });
  }
}

function changePage(delta, clicked) {
  const other = clicked === dom.prev ? dom.next : dom.prev;
  state.page += delta;
  renderPage();
  // A button that becomes disabled loses focus, so move focus to a button that is still usable.
  if (!clicked.disabled) clicked.focus();
  else if (!other.disabled) other.focus();
  else dom.tableRegion.focus();
}

// ---- submission -------------------------------------------------------------

function failureMessage(status) {
  if (status === 413) return 'The submission is too large. Your edits are kept. Remove some rows and try again.';
  if (status === 400) return 'The server could not read the submission. Your edits are kept. Try again; if this keeps happening, contact support.';
  return `The server could not save the submission (error ${status}). Your edits are kept. Try again.`;
}

function showServerErrors(errors) {
  const indexByLine = new Map(state.rows.map((row, index) => [row.line, index]));
  let first = null;
  let unmatched = 0;
  const flagged = new Set();

  for (const error of errors) {
    const index = indexByLine.get(error.line);
    if (index === undefined) {
      unmatched += 1;
      continue;
    }
    const key = COLUMNS.some((column) => column.key === error.column) ? error.column : SERVER_ROW;
    state.rows[index].serverErrors[key] = error.message;
    flagged.add(index);
    if (!first) first = { index, key };
  }

  let text = `The server rejected ${plural(errors.length, 'value')} in ${plural(flagged.size, 'row')}. Correct the marked rows and submit again.`;
  if (unmatched > 0) text += ` ${plural(unmatched, 'message')} could not be matched to a row.`;
  state.submitError = text;

  setPhase('ready');
  refreshSummary();
  renderSubmitError();
  if (first) goTo(first.index, first.key);
}

async function submit() {
  if (!canSubmit()) return;

  setPhase('submitting');
  state.submitError = '';
  renderSubmitError();

  const payload = {
    rows: state.rows.map((row) => ({ line: row.line, values: normalizeRowValues(row.values) })),
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);

  let response;
  let data = null;
  try {
    response = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    data = await response.json().catch(() => null);
  } catch (error) {
    clearTimeout(timer);
    state.submitError =
      error.name === 'AbortError'
        ? 'The server took too long to respond. Your edits are kept. Try again.'
        : 'Could not reach the server. Your edits are kept. Check your connection and try again.';
    setPhase('ready');
    renderSubmitError();
    dom.submitError.focus();
    return;
  }
  clearTimeout(timer);

  if (response.status === 201 && data) {
    showSuccess(data);
    return;
  }
  if (response.status === 422 && data && Array.isArray(data.errors)) {
    showServerErrors(data.errors);
    return;
  }
  state.submitError = failureMessage(response.status);
  setPhase('ready');
  renderSubmitError();
  dom.submitError.focus();
}

// ---- wiring -----------------------------------------------------------------

function init() {
  buildHead();

  dom.fileInput.addEventListener('change', () => {
    const file = dom.fileInput.files[0];
    if (file) handleFile(file);
  });
  dom.previewBody.addEventListener('input', onCellInput);
  dom.errorList.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) goTo(Number(button.dataset.index), button.dataset.key || null);
  });
  dom.onlyErrors.addEventListener('change', () => {
    state.onlyErrors = dom.onlyErrors.checked;
    state.page = 0;
    renderPage();
    announce(`${plural(visibleIndexes().length, 'row')} shown.`);
  });
  dom.prev.addEventListener('click', (event) => changePage(-1, event.currentTarget));
  dom.next.addEventListener('click', (event) => changePage(1, event.currentTarget));
  dom.submit.addEventListener('click', submit);
  dom.reset.addEventListener('click', () => {
    resetView();
    dom.fileInput.value = '';
    dom.fileInput.focus();
  });

  resetView();
}

init();
