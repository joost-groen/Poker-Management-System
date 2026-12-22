import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

test('upgrading keeps live games restricted and preserves closed results', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-upgrade-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.DB_FILE = join(dir, 'poker.db');

  // A pre-option database with an in-progress game and a settled one.
  const legacy = new DatabaseSync(process.env.DB_FILE);
  legacy.exec(`
    CREATE TABLE games (
      id INTEGER PRIMARY KEY, buy_in INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'live',
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at TEXT
    );
    CREATE TABLE players (id INTEGER PRIMARY KEY, name TEXT, archived INTEGER DEFAULT 0);
    CREATE TABLE game_players (
      game_id INTEGER REFERENCES games(id), player_id INTEGER REFERENCES players(id),
      final_stack INTEGER, PRIMARY KEY (game_id, player_id)
    );
    CREATE TABLE events (
      id INTEGER PRIMARY KEY, game_id INTEGER REFERENCES games(id), player_id INTEGER REFERENCES players(id),
      type TEXT, initial INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO players (id, name) VALUES (1, 'Anna'), (2, 'Ben');
    INSERT INTO games (id, buy_in) VALUES (1, 1000), (2, 2000);
    UPDATE games SET status = 'closed', closed_at = CURRENT_TIMESTAMP WHERE id = 2;
    INSERT INTO game_players VALUES (1, 1, NULL), (1, 2, NULL), (2, 1, 3000), (2, 2, 1000);
    INSERT INTO events (game_id, player_id, type, initial) VALUES
      (1, 1, 'buyin', 1), (1, 2, 'buyin', 1), (1, 1, 'cashout', 0),
      (2, 1, 'buyin', 1), (2, 2, 'buyin', 1);
  `);
  legacy.close();

  const { db } = await import('../src/db.ts');
  const games = await import('../src/games.ts');
  assert.equal(games.getGame(1).allowProfitCashouts, false);
  assert.throws(() => games.cashout(1, 1), { code: 'no_debt' });
  assert.equal(games.gameLog(1).length, 3);
  const closed = games.getGame(2);
  assert.equal(closed.allowProfitCashouts, false);
  assert.deepEqual(closed.players.map((p) => p.result), [1000, -1000]);
  assert.equal(closed.allowChipCorrection, false);
  assert.equal(closed.correctionGame, false);
  assert.equal(closed.correction, 0);

  // The file as it was before the update is kept next to the daily backups.
  const copies = readdirSync(join(dir, 'backups'));
  assert.equal(copies.length, 1);
  assert.match(copies[0], /^poker-before-update-.*\.db$/);
  const copy = new DatabaseSync(join(dir, 'backups', copies[0]), { readOnly: true });
  assert.equal(copy.prepare("SELECT 1 FROM pragma_table_info('games') WHERE name = 'correction'").get(), undefined);
  assert.equal((copy.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number }).n, 5);
  copy.close();

  const enabled = games.createGame(2000, [1, 2], true);
  db.close();

  // Run startup again against the upgraded file.
  const { db: reopened } = await import(new URL('../src/db.ts?restart', import.meta.url).href);
  assert.equal(reopened.prepare('SELECT allow_profit_cashouts FROM games WHERE id = ?').get(enabled.id).allow_profit_cashouts, 1);
  assert.deepEqual(reopened.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(reopened.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  reopened.close();
  assert.equal(readdirSync(join(dir, 'backups')).length, 1);
});
