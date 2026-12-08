import { score } from './engine';
import type { GameState } from './types';

/** One finished game on the score page. */
export interface ScoreEntry {
  playerId: string;
  playerName: string;
  score: number;
  /** Length of the game. Games of different lengths are ranked separately. */
  maxDays: number;
  daysPlayed: number;
  homeCityId: string;
  /** Date and time in ISO 8601 format. */
  finishedAt: string;
}

export interface ScorePlayer {
  playerId: string;
  playerName: string;
}

export interface RankOptions {
  /** Number of entries to return. The default is 10. */
  limit?: number;
  /** Only include games of this player. */
  playerId?: string;
  /** Only include games of this length. */
  maxDays?: number;
}

/**
 * Makes the score entry for a finished game.
 * Returns null if the game is still active or the player died.
 * A game that ends in death does not go on the score page.
 */
export function toScoreEntry(
  state: GameState,
  player: ScorePlayer,
  finishedAt: Date,
): ScoreEntry | null {
  if (state.status !== 'finished') return null;
  return {
    playerId: player.playerId,
    playerName: player.playerName,
    score: score(state),
    maxDays: state.maxDays,
    daysPlayed: state.day,
    homeCityId: state.homeCityId,
    finishedAt: finishedAt.toISOString(),
  };
}

/**
 * Returns the best entries, highest score first.
 * If two scores are equal, the game that finished first is ranked higher.
 */
export function rankScores(entries: readonly ScoreEntry[], options: RankOptions = {}): ScoreEntry[] {
  const { limit = 10, playerId, maxDays } = options;
  return entries
    .filter((entry) => playerId === undefined || entry.playerId === playerId)
    .filter((entry) => maxDays === undefined || entry.maxDays === maxDays)
    .sort((a, b) => b.score - a.score || a.finishedAt.localeCompare(b.finishedAt))
    .slice(0, limit);
}
