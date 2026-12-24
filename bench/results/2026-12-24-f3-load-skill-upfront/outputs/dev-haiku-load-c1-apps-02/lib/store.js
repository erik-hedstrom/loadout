'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LIMITS = { name: 40, text: 200 };
const NAME_PATTERN = /^[\p{L}\p{N} .'-]+$/u;

class StoreError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function cleanName(raw) {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 1 || name.length > LIMITS.name) {
    throw new StoreError(400, `Name must be 1-${LIMITS.name} characters.`);
  }
  if (!NAME_PATTERN.test(name)) {
    throw new StoreError(400, 'Name can only use letters, numbers, spaces, dots, apostrophes and hyphens.');
  }
  return name;
}

function cleanText(raw) {
  const text = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (text.length < 1 || text.length > LIMITS.text) {
    throw new StoreError(400, `Item must be 1-${LIMITS.text} characters.`);
  }
  return text;
}

function emptyState() {
  return { rev: 0, items: [], history: [] };
}

/**
 * Single source of truth for the list. All changes go through one queue, so
 * version checks and writes cannot interleave. Each change is written to disk
 * before it becomes visible in memory; if the write fails, nothing changes.
 */
class ListStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.state = emptyState();
    this.queue = Promise.resolve();
  }

  async load() {
    let raw;
    try {
      raw = await fs.promises.readFile(this.filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.state = emptyState();
        return this;
      }
      throw err;
    }
    const parsed = JSON.parse(raw);
    this.state = {
      rev: Number(parsed.rev) || 0,
      items: Array.isArray(parsed.items) ? parsed.items : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
    return this;
  }

  /** Public view: all items plus the 200 most recent history entries, newest first. */
  getView() {
    const s = this.state;
    return structuredClone({
      rev: s.rev,
      items: s.items,
      history: s.history.slice(-200).reverse(),
    });
  }

  addItem(actorName, rawText) {
    return this._commit(async () => {
      const by = cleanName(actorName);
      const text = cleanText(rawText);
      return (s) => {
        const item = {
          id: crypto.randomUUID(),
          text,
          bought: false,
          version: 1,
          addedBy: by,
          addedAt: new Date().toISOString(),
          boughtBy: null,
          boughtAt: null,
        };
        s.items.push(item);
        return { item, action: 'added', by, text };
      };
    });
  }

  /**
   * Toggle bought/unbought. The caller must pass the item version they saw.
   * If someone else changed the item since, this throws 409 and changes nothing.
   */
  toggleItem(actorName, itemId, expectedVersion) {
    return this._commit(async () => {
      const by = cleanName(actorName);
      return (s) => {
        const item = s.items.find((i) => i.id === itemId);
        if (!item) {
          throw new StoreError(404, 'That item no longer exists. The list has been refreshed.');
        }
        if (item.version !== Number(expectedVersion)) {
          throw new StoreError(
            409,
            `"${item.text}" was just changed by someone else. The list has been refreshed; please check it and try again.`,
            { item: structuredClone(item) },
          );
        }
        const now = new Date().toISOString();
        item.bought = !item.bought;
        item.version += 1;
        item.boughtBy = item.bought ? by : null;
        item.boughtAt = item.bought ? now : null;
        return { item, action: item.bought ? 'bought' : 'unbought', by, text: item.text };
      };
    });
  }

  /**
   * Runs `prepare` (async validation) and then `mutate` on a copy of the state.
   * The copy is saved to disk and only then swapped in.
   */
  _commit(prepare) {
    const run = this.queue.then(async () => {
      const mutate = await prepare();
      const next = structuredClone(this.state);
      const { item, action, by, text } = mutate(next);
      next.rev += 1;
      next.history.push({
        id: crypto.randomUUID(),
        rev: next.rev,
        at: new Date().toISOString(),
        by,
        action,
        itemId: item.id,
        text,
      });
      await this._persist(next);
      this.state = next;
      return { item: structuredClone(item), view: this.getView() };
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async _persist(next) {
    await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8');
    await fs.promises.rename(tmp, this.filePath);
  }
}

module.exports = { ListStore, StoreError, cleanName, cleanText };
