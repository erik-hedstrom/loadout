// SAMPLE migration runner. Lists pending migrations; applies them only with --apply.
import { readdir, readFile } from 'node:fs/promises';
import { createPool } from '../src/db.js';

const dir = new URL('../migrations/', import.meta.url);
const apply = process.argv.includes('--apply');
const pool = await createPool();
const client = await pool.connect();

try {
  const { rows } = await client.query("SELECT to_regclass('schema_migrations') AS t");
  const done = new Set(
    rows[0].t
      ? (await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name)
      : [],
  );
  const pending = (await readdir(dir))
    .filter((f) => f.endsWith('.sql') && !done.has(f))
    .sort();

  console.log(pending.length ? `Pending: ${pending.join(', ')}` : 'Nothing pending.');

  if (apply && pending.length) {
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    for (const name of pending) {
      await client.query('BEGIN');
      try {
        await client.query(await readFile(new URL(name, dir), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
        console.log(`Applied ${name}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } else if (pending.length) {
    console.log('Dry run. Re-run with --apply to apply.');
  }
} finally {
  client.release();
  await pool.end();
}
