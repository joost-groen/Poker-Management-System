import type { Player } from '../../shared/types.ts';
import { db } from './db.ts';
import { HttpError } from './http.ts';
import { correctionPlayer, setCorrectionPlayer } from './settings.ts';

interface PlayerRow {
  id: number;
  name: string;
  archived: number;
}

const toPlayer = (r: PlayerRow): Player => (r.archived ? { id: r.id, name: r.name, archived: true } : { id: r.id, name: r.name });

/** Who can join a game: without archived players and without the correction account. Admins may ask for everyone. */
export function listPlayers(everyone: boolean): Player[] {
  const rows = db.prepare(`
    SELECT p.id, p.name, p.archived, COUNT(g.id) AS games
    FROM players p
    LEFT JOIN game_players gp ON gp.player_id = p.id
    LEFT JOIN games g ON g.id = gp.game_id AND g.status = 'closed' AND g.is_correction = 0
    GROUP BY p.id ORDER BY p.name COLLATE NOCASE`).all() as unknown as (PlayerRow & { games: number })[];
  const account = correctionPlayer();
  return rows.filter((r) => everyone || (!r.archived && r.id !== account)).map((r) => ({ ...toPlayer(r), played: r.games }));
}

function get(id: number): PlayerRow {
  const p = db.prepare('SELECT id, name, archived FROM players WHERE id = ?').get(id) as PlayerRow | undefined;
  if (!p) throw new HttpError(404, 'player_not_found', 'Player not found');
  return p;
}

function exists(name: string): never {
  throw new HttpError(409, 'player_exists', `${name} already exists`, { name });
}

export function createPlayer(name: string): Player {
  try {
    const id = Number(db.prepare('INSERT INTO players (name) VALUES (?)').run(name).lastInsertRowid);
    return { id, name };
  } catch {
    return exists(name);
  }
}

export function renamePlayer(id: number, name: string): Player {
  const p = get(id);
  try {
    db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, id);
  } catch {
    exists(name);
  }
  return toPlayer({ ...p, name });
}

/**
 * Deletes a player without history. A player who played keeps their past games (so every game still adds up)
 * and is archived instead: hidden from lists, new games and the ranking.
 */
export function deletePlayer(id: number): { deleted: boolean; archived: boolean } {
  get(id);
  const played = db.prepare('SELECT 1 FROM game_players WHERE player_id = ? LIMIT 1').get(id);
  if (played) {
    db.prepare('UPDATE players SET archived = 1 WHERE id = ?').run(id);
    return { deleted: false, archived: true };
  }
  if (correctionPlayer() === id) setCorrectionPlayer(null);
  db.prepare('DELETE FROM players WHERE id = ?').run(id);
  return { deleted: true, archived: false };
}

export function restorePlayer(id: number): Player {
  const p = get(id);
  db.prepare('UPDATE players SET archived = 0 WHERE id = ?').run(id);
  return toPlayer({ ...p, archived: 0 });
}
