import type { Game, GameEvent, GamePlayer, GameStatus, GameSummary, LogEvent } from '../../shared/types.ts';
import { db, tx } from './db.ts';
import { HttpError } from './http.ts';
import { correctionPlayer } from './settings.ts';
import { settle } from './settle.ts';

interface GameRow {
  id: number;
  buy_in: number;
  allow_profit_cashouts: number;
  allow_chip_correction: number;
  correction: number;
  is_correction: number;
  status: GameStatus;
  started_at: string;
  closed_at: string | null;
}

interface LineRow {
  playerId: number;
  name: string;
  finalStack: number | null;
  buyins: number;
  cashouts: number;
}

const gameStmt = db.prepare('SELECT * FROM games WHERE id = ?');
const linesStmt = db.prepare(`
  SELECT gp.player_id AS playerId, p.name AS name, gp.final_stack AS finalStack,
         COUNT(CASE WHEN e.type = 'buyin' THEN 1 END) AS buyins,
         COUNT(CASE WHEN e.type = 'cashout' THEN 1 END) AS cashouts
  FROM game_players gp
  JOIN players p ON p.id = gp.player_id
  LEFT JOIN events e ON e.game_id = gp.game_id AND e.player_id = gp.player_id
  WHERE gp.game_id = ?
  GROUP BY gp.player_id, p.name, gp.final_stack
  ORDER BY p.name COLLATE NOCASE`);
const lastEventStmt = db.prepare(`
  SELECT e.id, e.type, e.player_id AS playerId, p.name
  FROM events e JOIN players p ON p.id = e.player_id
  WHERE e.game_id = ? AND e.initial = 0
  ORDER BY e.id DESC LIMIT 1`);
const firstEventStmt = db.prepare('SELECT MIN(created_at) AS firstAt FROM events WHERE game_id = ?');
const insertEvent = db.prepare('INSERT INTO events (game_id, player_id, type, initial) VALUES (?, ?, ?, ?)');
// A player whose last event is gone is no longer part of the game.
const dropIfEmpty = db.prepare(`
  DELETE FROM game_players WHERE game_id = ? AND player_id = ?
  AND NOT EXISTS (SELECT 1 FROM events WHERE game_id = ? AND player_id = ?)`);

function row(id: number): GameRow {
  const g = gameStmt.get(id) as GameRow | undefined;
  if (!g) throw new HttpError(404, 'game_not_found', 'Game not found');
  return g;
}

function liveRow(id: number): GameRow {
  const g = row(id);
  if (g.status !== 'live') throw new HttpError(409, 'game_closed', 'Game is closed');
  return g;
}

function line(g: GameRow, r: LineRow): GamePlayer {
  const debt = (r.buyins - r.cashouts) * g.buy_in;
  const result = g.status === 'closed' && r.finalStack !== null ? r.finalStack - debt : null;
  return { ...r, debt, result };
}

/** In closed games the group's correction account is not a player: its result is what the count was off by. */
function splitCorrection(g: GameRow, lines: GamePlayer[]) {
  const account = g.status === 'closed' ? correctionPlayer() : null;
  return {
    players: account === null ? lines : lines.filter((p) => p.playerId !== account),
    correction: g.correction + (lines.find((p) => p.playerId === account)?.result ?? 0),
  };
}

export function getGame(id: number): Game {
  const g = row(id);
  const { players, correction } = splitCorrection(g, (linesStmt.all(id) as unknown as LineRow[]).map((r) => line(g, r)));
  const totalIn = players.reduce((s, p) => s + p.buyins, 0) * g.buy_in;
  const totalOut = players.reduce((s, p) => s + p.cashouts, 0) * g.buy_in;
  const firstAt = (firstEventStmt.get(id) as { firstAt: string | null }).firstAt;
  const minutes = g.closed_at && firstAt ? Math.max(0, Math.round((Date.parse(g.closed_at) - Date.parse(firstAt)) / 60_000)) : null;
  const transfers =
    g.status === 'closed'
      ? settle([
          ...players.map((p) => ({ id: p.playerId, name: p.name, balance: p.result ?? 0 })),
          { id: 0, name: 'Correction', balance: correction },
        ])
      : [];
  return {
    id: g.id,
    buyIn: g.buy_in,
    allowProfitCashouts: g.allow_profit_cashouts === 1,
    allowChipCorrection: g.allow_chip_correction === 1,
    correctionGame: g.is_correction === 1,
    status: g.status,
    startedAt: g.started_at,
    closedAt: g.closed_at,
    firstAt,
    minutes,
    players,
    correction,
    totals: { in: totalIn, out: totalOut, onTable: totalIn - totalOut },
    transfers,
    lastEvent: g.status === 'live' ? ((lastEventStmt.get(id) as GameEvent | undefined) ?? null) : null,
  };
}

interface SummaryRow {
  id: number;
  buyIn: number;
  status: GameStatus;
  startedAt: string;
  closedAt: string | null;
  isCorrection: number;
  playerId: number;
  name: string;
  finalStack: number | null;
  buyins: number;
  cashouts: number;
  firstAt: string | null;
}

const summaryStmt = db.prepare(`
  SELECT g.id, g.buy_in AS buyIn, g.status, g.started_at AS startedAt, g.closed_at AS closedAt, g.is_correction AS isCorrection,
         gp.player_id AS playerId, p.name, gp.final_stack AS finalStack,
         COUNT(CASE WHEN e.type = 'buyin' THEN 1 END) AS buyins,
         COUNT(CASE WHEN e.type = 'cashout' THEN 1 END) AS cashouts,
         MIN(e.created_at) AS firstAt
  FROM games g
  JOIN game_players gp ON gp.game_id = g.id
  JOIN players p ON p.id = gp.player_id
  LEFT JOIN events e ON e.game_id = g.id AND e.player_id = gp.player_id
  GROUP BY g.id, gp.player_id
  ORDER BY g.status = 'live' DESC, g.started_at DESC, g.id DESC, p.name COLLATE NOCASE`);

/** Live games first, then newest first. One query for all of them: clients poll this list. */
export function listGames(): GameSummary[] {
  const account = correctionPlayer();
  const list: GameSummary[] = [];
  const first = new Map<number, string>();
  for (const r of summaryStmt.iterate() as Iterable<unknown> as Iterable<SummaryRow>) {
    let g = list.at(-1);
    if (g?.id !== r.id) {
      g = {
        id: r.id, buyIn: r.buyIn, status: r.status, startedAt: r.startedAt, playerCount: 0, buyins: 0, onTable: 0,
        topName: null, topResult: null, minutes: null, correctionGame: r.isCorrection === 1, lines: [],
      };
      list.push(g);
    }
    if (r.firstAt && r.firstAt < (first.get(r.id) ?? '~')) first.set(r.id, r.firstAt);
    const from = first.get(r.id);
    if (r.closedAt && from) g.minutes = Math.max(0, Math.round((Date.parse(r.closedAt) - Date.parse(from)) / 60_000));
    const closed = r.status === 'closed';
    if (closed && r.playerId === account) continue;
    const debt = (r.buyins - r.cashouts) * r.buyIn;
    g.playerCount++;
    g.buyins += r.buyins;
    g.onTable += debt;
    g.lines.push(closed && r.finalStack !== null ? r.finalStack - debt : debt);
    if (closed && r.finalStack !== null && r.finalStack - debt > (g.topResult ?? 0)) {
      g.topName = r.name;
      g.topResult = r.finalStack - debt;
    }
  }
  return list;
}

/** Only active (not archived) players can join games. */
function assertPlayers(ids: number[]) {
  const found = db.prepare(`SELECT COUNT(*) AS n FROM players WHERE archived = 0 AND id IN (${ids.map(() => '?').join(',')})`).get(...ids) as { n: number };
  if (found.n !== ids.length) throw new HttpError(400, 'unknown_player', 'Unknown player');
}

export function createGame(buyIn: number, playerIds: number[], allowProfitCashouts = false, allowChipCorrection = false): Game {
  const ids = [...new Set(playerIds)];
  if (ids.length < 2) throw new HttpError(400, 'min_players', 'Pick at least 2 players');
  assertPlayers(ids);
  const id = tx(() => {
    const insert = db.prepare('INSERT INTO games (buy_in, allow_profit_cashouts, allow_chip_correction) VALUES (?, ?, ?)');
    const gameId = Number(insert.run(buyIn, Number(allowProfitCashouts), Number(allowChipCorrection)).lastInsertRowid);
    const join = db.prepare('INSERT INTO game_players (game_id, player_id) VALUES (?, ?)');
    for (const pid of ids) {
      join.run(gameId, pid);
      insertEvent.run(gameId, pid, 'buyin', 1);
    }
    return gameId;
  });
  return getGame(id);
}

function inGame(g: Game, playerId: number): GamePlayer {
  const p = g.players.find((x) => x.playerId === playerId);
  if (!p) throw new HttpError(404, 'not_in_game', 'Player is not in this game');
  return p;
}

export function joinGame(id: number, playerId: number): Game {
  liveRow(id);
  assertPlayers([playerId]);
  tx(() => {
    const res = db.prepare('INSERT OR IGNORE INTO game_players (game_id, player_id) VALUES (?, ?)').run(id, playerId);
    if (res.changes === 0) throw new HttpError(409, 'already_in_game', 'Player already in game');
    insertEvent.run(id, playerId, 'buyin', 0);
  });
  return getGame(id);
}

export function rebuy(id: number, playerId: number): Game {
  liveRow(id);
  inGame(getGame(id), playerId);
  insertEvent.run(id, playerId, 'buyin', 0);
  return getGame(id);
}

// Profit can come from another player's buy-in. Removing that buy-in must still
// leave a table total that can be settled with non-negative final stacks.
function editLedger(id: number, edit: () => void): Game {
  return tx(() => {
    liveRow(id);
    edit();
    const updated = getGame(id);
    if (updated.allowProfitCashouts && updated.totals.onTable < 0) {
      throw new HttpError(409, 'insufficient_chips', 'Not enough chips on the table');
    }
    return updated;
  });
}

export function cashout(id: number, playerId: number): Game {
  return editLedger(id, () => {
    const g = getGame(id);
    const p = inGame(g, playerId);
    if (!g.allowProfitCashouts && p.debt < g.buyIn) {
      throw new HttpError(409, 'no_debt', `${p.name} has no debt left to cash out`, { name: p.name });
    }
    insertEvent.run(id, playerId, 'cashout', 0);
  });
}

export function undo(id: number): Game {
  return editLedger(id, () => {
    const last = lastEventStmt.get(id) as GameEvent | undefined;
    if (!last) throw new HttpError(409, 'nothing_to_undo', 'Nothing to undo');
    db.prepare('DELETE FROM events WHERE id = ?').run(last.id);
    dropIfEmpty.run(id, last.playerId, id, last.playerId);
  });
}

/** `correct`: the client has seen that the count is off and books the difference as the game's correction. */
export function closeGame(id: number, stacks: Map<number, number>, correct = false): Game {
  liveRow(id);
  const g = getGame(id);
  if (stacks.size !== g.players.length || g.players.some((p) => !stacks.has(p.playerId))) {
    throw new HttpError(400, 'stacks_incomplete', 'Enter a final stack for every player');
  }
  const counted = [...stacks.values()].reduce((s, v) => s + v, 0);
  const off = counted - g.totals.onTable;
  if (off !== 0 && !(correct && g.allowChipCorrection)) {
    throw new HttpError(409, 'stacks_mismatch', `Stacks add up to ${counted / 100}, table holds ${g.totals.onTable / 100}`, {
      counted,
      onTable: g.totals.onTable,
    });
  }
  tx(() => {
    const set = db.prepare('UPDATE game_players SET final_stack = ? WHERE game_id = ? AND player_id = ?');
    for (const [pid, stack] of stacks) set.run(stack, id, pid);
    db.prepare(`UPDATE games SET status = 'closed', correction = ?, closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`).run(0 - off, id);
  });
  return getGame(id);
}

// Admin operations

export function reopenGame(id: number): Game {
  const g = row(id);
  if (g.status !== 'closed') throw new HttpError(409, 'game_live', 'Game is already live');
  tx(() => {
    db.prepare('UPDATE game_players SET final_stack = NULL WHERE game_id = ?').run(id);
    db.prepare(`UPDATE games SET status = 'live', correction = 0, closed_at = NULL WHERE id = ?`).run(id);
  });
  return getGame(id);
}

export function deleteGame(id: number) {
  row(id);
  db.prepare('DELETE FROM games WHERE id = ?').run(id);
}

export interface GameChanges {
  /** Moves the game to another day, keeping its time of day. */
  day?: string;
  correctionGame?: boolean;
  allowChipCorrection?: boolean;
}

export function changeGame(id: number, { day, correctionGame, allowChipCorrection }: GameChanges): Game {
  const g = row(id);
  tx(() => {
    if (day !== undefined) db.prepare('UPDATE games SET started_at = ? WHERE id = ?').run(day + g.started_at.slice(10), id);
    if (correctionGame !== undefined) db.prepare('UPDATE games SET is_correction = ? WHERE id = ?').run(Number(correctionGame), id);
    if (allowChipCorrection !== undefined) db.prepare('UPDATE games SET allow_chip_correction = ? WHERE id = ?').run(Number(allowChipCorrection), id);
  });
  return getGame(id);
}

export function gameLog(id: number): LogEvent[] {
  row(id);
  const rows = db.prepare(`
    SELECT e.id, e.type, e.player_id AS playerId, p.name, e.initial, e.created_at AS createdAt
    FROM events e JOIN players p ON p.id = e.player_id
    WHERE e.game_id = ? ORDER BY e.id`).all(id) as unknown as (Omit<LogEvent, 'initial'> & { initial: number })[];
  return rows.map((r) => ({ ...r, initial: r.initial === 1 }));
}

/** Removes any single entry of a live game's log; a player left without entries leaves the game. */
export function deleteEvent(id: number, eventId: number): Game {
  return editLedger(id, () => {
    const e = db.prepare('SELECT player_id AS playerId FROM events WHERE id = ? AND game_id = ?').get(eventId, id) as { playerId: number } | undefined;
    if (!e) throw new HttpError(404, 'event_not_found', 'Entry not found');
    db.prepare('DELETE FROM events WHERE id = ?').run(eventId);
    dropIfEmpty.run(id, e.playerId, id, e.playerId);
  });
}

export function removeFromGame(id: number, playerId: number): Game {
  return editLedger(id, () => {
    inGame(getGame(id), playerId);
    db.prepare('DELETE FROM events WHERE game_id = ? AND player_id = ?').run(id, playerId);
    db.prepare('DELETE FROM game_players WHERE game_id = ? AND player_id = ?').run(id, playerId);
  });
}
