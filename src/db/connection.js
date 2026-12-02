import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export const MEMORY_DATABASE = ':memory:';

export function openDatabase(path = MEMORY_DATABASE) {
  if (typeof path !== 'string' || path.trim() === '') {
    throw new TypeError('database path must be a non-empty string');
  }
  if (path !== MEMORY_DATABASE) {
    mkdirSync(dirname(resolve(path)), { recursive: true });
  }

  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys = ON');
  if (path !== MEMORY_DATABASE) {
    database.exec('PRAGMA journal_mode = WAL');
    database.exec('PRAGMA busy_timeout = 5000');
  }
  database.exec(SCHEMA);
  const bookingColumns = new Set(
    database.prepare('PRAGMA table_info(bookings)').all().map((column) => column.name),
  );
  for (const [name, definition] of [
    ['paid_at', 'TEXT'],
    ['expires_at', 'TEXT'],
    ['cancelled_at', 'TEXT'],
    ['expired_at', 'TEXT'],
    ['refund_amount_cents', 'INTEGER'],
    ['checked_in_at', 'TEXT'],
  ]) {
    if (!bookingColumns.has(name)) {
      database.exec(`ALTER TABLE bookings ADD COLUMN ${name} ${definition}`);
    }
  }
  const userColumns = new Set(
    database.prepare('PRAGMA table_info(users)').all().map((column) => column.name),
  );
  if (!userColumns.has('password_hash')) {
    database.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }
  return database;
}
