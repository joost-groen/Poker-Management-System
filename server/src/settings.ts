import type { Settings } from '../../shared/types.ts';
import { db } from './db.ts';
import { HttpError } from './http.ts';

// Before games could be closed with a chip correction, groups let an extra account ("Bot") take the difference.
// Naming that account here makes those games read like corrected ones. Nothing is rewritten: clearing the setting
// brings the account back as an ordinary player.
const CORRECTION_PLAYER = 'correction_player_id';

const getStmt = db.prepare('SELECT value FROM settings WHERE key = ?');

export function correctionPlayer(): number | null {
  const row = getStmt.get(CORRECTION_PLAYER) as { value: string } | undefined;
  return row ? Number(row.value) : null;
}

export function setCorrectionPlayer(id: number | null) {
  if (id === null) {
    db.prepare('DELETE FROM settings WHERE key = ?').run(CORRECTION_PLAYER);
    return;
  }
  if (!db.prepare('SELECT 1 FROM players WHERE id = ?').get(id)) throw new HttpError(404, 'player_not_found', 'Player not found');
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(CORRECTION_PLAYER, String(id));
}

export const settings = (): Settings => ({ correctionPlayerId: correctionPlayer() });
