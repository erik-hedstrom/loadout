'use strict';

// Data layer for the grocery list. No HTTP here, so it can be tested directly.
//
// Concurrency model: Node runs JavaScript on one thread, and every change below
// is a synchronous read-modify-write. Two phones can never interleave inside one
// change. The remaining risk is two phones acting on a stale view of the list,
// so each item carries a `version` and check-offs must say which version the
// user saw. If that version is out of date, the change is rejected with a 409.

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const MAX_ITEM_LENGTH = 80;
const MAX_PERSON_LENGTH = 30;
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const HISTORY_LIMIT = 500; // most recent history entries sent to clients

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra || {};
  }
}

function cleanText(value, max, label) {
  if (typeof value !== 'string') throw new HttpError(400, `${label} is required.`);
  const text = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) throw new HttpError(400, `${label} is required.`);
  if (text.length > max) throw new HttpError(400, `${label} must be ${max} characters or fewer.`);
  return text;
}

function emptyState() {
  return { rev: 0, items: [], events: [] };
}

function readFile(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return emptyState();
    throw err;
  }
  const parsed = JSON.parse(raw);
  return {
    rev: Number.isInteger(parsed.rev) ? parsed.rev : 0,
    items: Array.isArray(parsed.items) ? parsed.items : [],
    events: Array.isArray(parsed.events) ? parsed.events : [],
  };
}

function writeFile(filePath, state) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  // Write to a temp file and rename it over the real one, so a crash mid-write
  // cannot leave a half-written list behind.
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function createStore(filePath) {
  let state = readFile(filePath);

  // Build the change on a copy, write it to disk, and only then make it live.
  // If the write fails, the in-memory list is unchanged.
  function change(fn) {
    const draft = structuredClone(state);
    const outcome = fn(draft);
    if (outcome.changed) {
      writeFile(filePath, draft);
      state = draft;
    }
    return outcome.value;
  }

  function recordEvent(draft, by, action, item) {
    draft.rev += 1;
    draft.events.push({
      id: randomUUID(),
      rev: draft.rev,
      at: new Date().toISOString(),
      by,
      action, // 'added' | 'bought' | 'unbought'
      itemId: item.id,
      itemName: item.name,
    });
  }

  function getState() {
    return {
      rev: state.rev,
      items: state.items,
      events: state.events.slice(-HISTORY_LIMIT),
    };
  }

  // `id` is optional and supplied by the client. If the same id arrives again
  // (for example, a retry after a dropped connection), the existing item is
  // returned and nothing is duplicated.
  function addItem({ name, by, id } = {}) {
    const itemName = cleanText(name, MAX_ITEM_LENGTH, 'Item name');
    const who = cleanText(by, MAX_PERSON_LENGTH, 'Your name');
    const itemId = id === undefined ? randomUUID() : id;
    if (typeof itemId !== 'string' || !ID_PATTERN.test(itemId)) {
      throw new HttpError(400, 'Invalid item id.');
    }

    return change((draft) => {
      const existing = draft.items.find((i) => i.id === itemId);
      if (existing) return { changed: false, value: { item: existing, created: false } };

      const now = new Date().toISOString();
      const item = {
        id: itemId,
        name: itemName,
        bought: false,
        version: 1,
        addedBy: who,
        addedAt: now,
        updatedBy: who,
        updatedAt: now,
      };
      draft.items.push(item);
      recordEvent(draft, who, 'added', item);
      return { changed: true, value: { item, created: true } };
    });
  }

  // `expectedVersion` is the item version the user last saw.
  // - Already in the requested state: accepted as a no-op (nothing is overwritten).
  // - Version matches: applied, version increments, history entry recorded.
  // - Version differs: rejected with 409 and the current item, so the UI can show
  //   who changed it instead of silently overwriting.
  function setBought({ itemId, bought, by, expectedVersion } = {}) {
    if (typeof bought !== 'boolean') throw new HttpError(400, 'bought must be true or false.');
    if (!Number.isInteger(expectedVersion)) throw new HttpError(400, 'expectedVersion is required.');
    const who = cleanText(by, MAX_PERSON_LENGTH, 'Your name');

    return change((draft) => {
      const item = draft.items.find((i) => i.id === itemId);
      if (!item) throw new HttpError(404, 'That item no longer exists.');

      if (item.bought === bought) {
        return { changed: false, value: { item, changed: false } };
      }
      if (expectedVersion !== item.version) {
        throw new HttpError(
          409,
          `${item.updatedBy} just changed "${item.name}". Check the list and try again.`,
          { item }
        );
      }

      item.bought = bought;
      item.version += 1;
      item.updatedBy = who;
      item.updatedAt = new Date().toISOString();
      recordEvent(draft, who, bought ? 'bought' : 'unbought', item);
      return { changed: true, value: { item, changed: true } };
    });
  }

  return { getState, addItem, setBought };
}

module.exports = { createStore, HttpError, MAX_ITEM_LENGTH, MAX_PERSON_LENGTH };
