import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const file = process.env.DB_FILE ?? 'data/poker.db';
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });

export const db = new DatabaseSync(file);

/** Taken before anything is created: false for a database this start is about to set up from scratch. */
const existing = file !== ':memory:' && Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'games'").get());

const now = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS players (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL DEFAULT ${now}
  );

  CREATE TABLE IF NOT EXISTS games (
    id         INTEGER PRIMARY KEY,
    buy_in     INTEGER NOT NULL CHECK (buy_in > 0),
    status     TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'closed')),
    started_at TEXT NOT NULL DEFAULT ${now},
    closed_at  TEXT
  );

  CREATE TABLE IF NOT EXISTS game_players (
    game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES players(id),
    final_stack INTEGER,
    PRIMARY KEY (game_id, player_id)
  );

  -- Every buy-in and cash-out moves exactly one games.buy_in. 'initial' marks the opening buy-ins.
  CREATE TABLE IF NOT EXISTS events (
    id         INTEGER PRIMARY KEY,
    game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id  INTEGER NOT NULL REFERENCES players(id),
    type       TEXT NOT NULL CHECK (type IN ('buyin', 'cashout')),
    initial    INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${now}
  );
  CREATE INDEX IF NOT EXISTS events_game ON events (game_id, player_id);
`);

// Migrations for databases created by earlier versions. They only ever add: no existing row is rewritten, and an
// older version of the app still runs on the result.
const ADDED: [table: string, column: string, definition: string][] = [
  ['players', 'archived', 'INTEGER NOT NULL DEFAULT 0'],
  // Existing games and clients that omit the option keep the original cash-out limit.
  ['games', 'allow_profit_cashouts', 'INTEGER NOT NULL DEFAULT 0 CHECK (allow_profit_cashouts IN (0, 1))'],
  // The game may close although the counted chips do not add up.
  ['games', 'allow_chip_correction', 'INTEGER NOT NULL DEFAULT 0 CHECK (allow_chip_correction IN (0, 1))'],
  // What the count was off by, in cents, as the result of the correction: the players' results plus this are 0.
  ['games', 'correction', 'INTEGER NOT NULL DEFAULT 0'],
  // Flagged by an admin: the money counts, the evening does not.
  ['games', 'is_correction', 'INTEGER NOT NULL DEFAULT 0 CHECK (is_correction IN (0, 1))'],
];
const missing = ADDED.filter(([table, column]) => !db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column));

if (missing.length > 0) {
  if (existing) copyBeforeUpdate();
  tx(() => {
    for (const [table, column, definition] of missing) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  });
}

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

/** The file as the previous version left it. Its name keeps it out of the daily clean-up. */
function copyBeforeUpdate() {
  const dir = process.env.BACKUP_DIR ?? join(dirname(file), 'backups');
  const copy = join(dir, `poker-before-update-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.db`);
  try {
    mkdirSync(dir, { recursive: true });
    db.prepare('VACUUM INTO ?').run(copy);
    console.log(`Updating the database. Copy of the previous state: ${copy}`);
  } catch (err) {
    console.error('Could not copy the database before updating it', err);
  }
}

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
