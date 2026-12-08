import {
  GameError,
  applyAction,
  createGame,
  rankScores,
  toPublicView,
  toScoreEntry,
  type GameState,
  type ScoreEntry,
} from '../engine';
import type { GameClient, Result } from './types';

// Guest play. The engine runs in the browser and the game is kept in
// browser storage. Scores stay on this device.

const GAME_KEY = 'trappin.game';
const SCORES_KEY = 'trappin.scores';
const NAME_KEY = 'trappin.name';
const GUEST_ID = 'guest';

// Browser storage can be unavailable or full. The game still works without it.
function read<T>(key: string): T | null {
  try {
    const text = window.localStorage.getItem(key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore. The current game continues in memory.
  }
}

export function savedGuestName(): string {
  return read<string>(NAME_KEY) ?? '';
}

export function createLocalClient(): GameClient {
  let state = read<GameState>(GAME_KEY);
  let playerName = savedGuestName() || 'Guest';

  const keep = (next: GameState): Result => {
    state = next;
    write(GAME_KEY, next);
    return { ok: true, game: toPublicView(next) };
  };

  return {
    mode: 'guest',
    get playerName() {
      return playerName;
    },

    async resume() {
      return state && state.status === 'active' ? toPublicView(state) : null;
    },

    async start(choices) {
      playerName = choices.playerName.trim().slice(0, 16) || 'Guest';
      write(NAME_KEY, playerName);
      try {
        const seed = crypto.getRandomValues(new Uint32Array(1))[0];
        return keep(createGame({ seed, maxDays: choices.maxDays, startCityId: choices.startCityId }));
      } catch (error) {
        if (error instanceof GameError) return { ok: false, code: error.code, message: error.message };
        throw error;
      }
    },

    async act(action) {
      if (!state) return { ok: false, code: 'no_game', message: 'Start a new game first.' };
      try {
        const next = applyAction(state, action);
        const entry = toScoreEntry(next, { playerId: GUEST_ID, playerName }, new Date());
        if (entry) write(SCORES_KEY, [...(read<ScoreEntry[]>(SCORES_KEY) ?? []), entry]);
        return keep(next);
      } catch (error) {
        if (error instanceof GameError) return { ok: false, code: error.code, message: error.message };
        throw error;
      }
    },

    async scores(maxDays) {
      const entries = read<ScoreEntry[]>(SCORES_KEY) ?? [];
      const mine = rankScores(entries, { maxDays });
      // Guest scores stay on this device, so the two lists are the same.
      return { mine, everyone: mine };
    },
  };
}
