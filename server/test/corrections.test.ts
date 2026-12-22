import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.DB_FILE = ':memory:';
const { db } = await import('../src/db.ts');
const games = await import('../src/games.ts');
const players = await import('../src/players.ts');
const settings = await import('../src/settings.ts');
const { stats } = await import('../src/analytics.ts');
const { playerDetail, ranking } = await import('../src/stats.ts');

const [anna, ben, chris, bot] = ['Anna', 'Ben', 'Chris', 'Bot'].map((n) => players.createPlayer(n).id);
const at = (id: number, iso: string) => db.prepare('UPDATE games SET started_at = ? WHERE id = ?').run(iso, id);
const net = () => Object.fromEntries(ranking(null).rows.map((r) => [r.name, r.net]));

test('chip correction: only with the option and only when confirmed', () => {
  const strict = games.createGame(1000, [anna, ben]);
  assert.equal(strict.allowChipCorrection, false);
  assert.throws(() => games.closeGame(strict.id, new Map([[anna, 1500], [ben, 300]]), true), { code: 'stacks_mismatch' });
  games.deleteGame(strict.id);

  const g = games.createGame(1000, [anna, ben], false, true);
  assert.throws(() => games.closeGame(g.id, new Map([[anna, 1500], [ben, 300]])), { code: 'stacks_mismatch' });
  // €2 are missing from the table: Ben owes €7, Anna gets €5, the correction holds the rest.
  let closed = games.closeGame(g.id, new Map([[anna, 1500], [ben, 300]]), true);
  assert.equal(closed.correction, 200);
  assert.equal(closed.players.reduce((s, p) => s + p.result!, 0) + closed.correction, 0);
  assert.deepEqual(closed.transfers.map((t) => [t.from, t.to, t.amount]), [[ben, anna, 500], [ben, 0, 200]]);

  // Reopening forgets it; too many chips work the other way round.
  assert.equal(games.reopenGame(g.id).correction, 0);
  closed = games.closeGame(g.id, new Map([[anna, 1500], [ben, 650]]), true);
  assert.equal(closed.correction, -150);
  assert.deepEqual(closed.transfers.map((t) => [t.from, t.to, t.amount]), [[ben, anna, 350], [0, anna, 150]]);
  assert.equal(stats(null).chipCorrections, -150);
  games.deleteGame(g.id);
});

test('the correction account of older games: neither a player nor a loss of money', () => {
  const g = games.createGame(1000, [anna, ben, bot]);
  games.closeGame(g.id, new Map([[anna, 1500], [ben, 200], [bot, 1300]]));
  const before = games.getGame(g.id);
  const pots = stats(null).volume;

  settings.setCorrectionPlayer(bot);
  const after = games.getGame(g.id);
  assert.deepEqual(after.players.map((p) => [p.name, p.result]), [['Anna', 500], ['Ben', -800]]);
  assert.equal(after.correction, 300);
  assert.deepEqual(after.transfers.map((t) => t.amount), before.transfers.map((t) => t.amount));
  assert.deepEqual(games.listGames()[0].lines, [500, -800]);
  assert.equal(games.listGames()[0].playerCount, 2);
  const s = stats(null);
  assert.equal(s.chipCorrections, 300);
  assert.equal(s.volume, pots - 1000);
  assert.equal(s.avgPlayers, 2);
  assert.equal(s.attendance.some((a) => a.name === 'Bot'), false);
  assert.deepEqual(net(), { Anna: 500, Ben: -800 });
  assert.equal(playerDetail(anna).games[0].field, 2);
  assert.equal(players.listPlayers(false).some((p) => p.id === bot), false);
  assert.equal(players.listPlayers(true).some((p) => p.id === bot), true);

  // Nothing was rewritten.
  settings.setCorrectionPlayer(null);
  assert.deepEqual(games.getGame(g.id), before);
  settings.setCorrectionPlayer(bot);

  // A game still running with the account closes as before.
  const live = games.reopenGame(g.id);
  assert.equal(live.players.length, 3);
  assert.equal(games.closeGame(g.id, new Map([[anna, 1500], [ben, 200], [bot, 1300]])).correction, 300);
  games.deleteGame(g.id);
  settings.setCorrectionPlayer(null);
});

test('correction games: the money counts, the evening does not', () => {
  const a = games.createGame(1000, [anna, ben]).id;
  games.closeGame(a, new Map([[anna, 1500], [ben, 500]]));
  at(a, '2026-09-01T19:00:00.000Z');
  const fix = games.createGame(1000, [anna, ben, chris]).id;
  games.closeGame(fix, new Map([[anna, 0], [ben, 2400], [chris, 600]]));
  at(fix, '2026-09-02T19:00:00.000Z');
  const b = games.createGame(1000, [anna, ben]).id;
  games.closeGame(b, new Map([[anna, 1200], [ben, 800]]));
  at(b, '2026-09-08T19:00:00.000Z');
  const flat = stats(null);

  assert.equal(games.changeGame(fix, { correctionGame: true }).correctionGame, true);
  assert.equal(games.listGames().find((g) => g.id === fix)!.correctionGame, true);
  const s = stats(null);
  assert.deepEqual(s.games.map((g) => g.gameId), [a, b]);
  assert.equal(s.volume, flat.volume - 3000);
  assert.equal(s.won, 700);
  assert.deepEqual(s.attendance.map((x) => [x.name, x.games]), [['Anna', 2], ['Ben', 2]]);
  assert.equal(s.records.find((r) => r.kind === 'biggestWin')!.value, 500);
  assert.equal(s.records.find((r) => r.kind === 'winStreak')!.value, 2);

  // Money: unchanged by the flag, booked on the last game before it.
  assert.deepEqual(net(), { Ben: 700, Anna: -300, Chris: -400 });
  assert.deepEqual(s.people.find((p) => p.name === 'Anna'), { playerId: anna, name: 'Anna', net: -300, results: [[1, 500], [2, 200]], corrections: [[1, -1000]] });
  assert.deepEqual(s.race.find((p) => p.name === 'Anna')!.balance, [0, -500, -300]);

  const rows = Object.fromEntries(ranking(null).rows.map((r) => [r.name, r]));
  assert.deepEqual([rows.Anna.games, rows.Anna.wins, rows.Anna.best, rows.Anna.worst, rows.Anna.avg], [2, 2, 500, 200, -150]);
  assert.deepEqual([rows.Chris.games, rows.Chris.net, rows.Chris.avg, rows.Chris.best, rows.Chris.worst], [0, -400, 0, 0, 0]);

  const detail = playerDetail(anna);
  assert.deepEqual(detail.attendance, { played: 2, total: 2 });
  assert.deepEqual(detail.games.map((g) => g.correction ?? false), [false, true, false]);
  assert.equal(players.listPlayers(false).find((p) => p.id === chris)!.played, 0);

  // A month with nothing but a correction still shows the money.
  games.deleteGame(b);
  games.deleteGame(a);
  assert.deepEqual(stats(null).games, []);
  assert.deepEqual(net(), { Ben: 1400, Chris: -400, Anna: -1000 });
  games.deleteGame(fix);
});
