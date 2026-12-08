import {
  GameError,
  applyAction,
  createGame,
  toPublicView,
  toScoreEntry,
  type Action,
  type GameState,
  type PublicGameState,
  type ScoreEntry,
} from '../../../src/engine';

// The game operations of the function. This file has no Amplify code, so
// tests can run the operations with a store that keeps games in memory.

export type Reply =
  | { ok: true; game: PublicGameState | null }
  | { ok: false; code: string; message: string };

export interface GameArguments {
  playerName?: string;
  maxDays?: number | null;
  startCityId?: string | null;
  action?: unknown;
}

/**
 * The payload that the Amplify function resolver sends to the function.
 * The operation name is in `fieldName` at the top level.
 * The payload has no `info` object. The handler type from Amplify
 * (AppSyncResolverHandler) declares `info`, but Amplify does not send it.
 */
export interface GameFunctionEvent {
  typeName: string;
  fieldName: string;
  arguments: GameArguments;
  /** The signed-in player. Null if the request has no player. */
  identity: { sub?: string } | null;
  source?: unknown;
  request?: unknown;
  prev?: unknown;
}

/** The record of one player: the game that the player is in now. */
export interface StoredGame {
  playerName: string;
  /** Null if the record is there but the function cannot read its state. */
  state: GameState | null;
}

/** The storage that the operations use. The function supplies the data tables. */
export interface GameStore {
  /** Returns null if the player has no record. */
  load: (playerId: string) => Promise<StoredGame | null>;
  /** `exists` tells the store to replace the record and not to add one. */
  save: (playerId: string, playerName: string, state: GameState, exists: boolean) => Promise<void>;
  saveScore: (entry: ScoreEntry) => Promise<void>;
}

export interface GameHandlerOptions {
  store: GameStore;
  /** Returns the seed for a new game. */
  newSeed: () => number;
  /** Returns the current date and time. */
  now: () => Date;
}

const NAME_LENGTH_LIMIT = 16;
const DEFAULT_NAME = 'Player';

const refuse = (code: string, message: string): Reply => ({ ok: false, code, message });

/** JSON values can arrive as text or as objects. Accept both. */
export const fromJson = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};

const cleanName = (name: unknown): string => {
  const text = typeof name === 'string' ? name : '';
  // Remove control characters, then limit the length.
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_LENGTH_LIMIT);
  return cleaned || DEFAULT_NAME;
};

const isActionObject = (value: unknown): value is Action =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Makes the function that runs one game operation for one request. */
export const createGameHandler =
  ({ store, newSeed, now }: GameHandlerOptions) =>
  async (event: GameFunctionEvent): Promise<Reply> => {
    const playerId = event.identity?.sub;
    if (!playerId) return refuse('not_signed_in', 'Sign in to play.');

    const operation = event.fieldName;

    try {
      switch (operation) {
        case 'currentGame': {
          const record = await store.load(playerId);
          return { ok: true, game: record?.state ? toPublicView(record.state) : null };
        }

        case 'startGame': {
          const existing = await store.load(playerId);
          const state = createGame({
            seed: newSeed(),
            maxDays: event.arguments.maxDays ?? undefined,
            startCityId: event.arguments.startCityId ?? undefined,
          });
          await store.save(playerId, cleanName(event.arguments.playerName), state, existing !== null);
          return { ok: true, game: toPublicView(state) };
        }

        case 'takeAction': {
          const record = await store.load(playerId);
          if (!record?.state) return refuse('no_game', 'Start a new game first.');

          const action = fromJson(event.arguments.action);
          if (!isActionObject(action)) return refuse('invalid_option', 'The action is not valid.');

          const next = applyAction(record.state, action);
          await store.save(playerId, record.playerName, next, true);
          const entry = toScoreEntry(next, { playerId, playerName: record.playerName }, now());
          if (entry) await store.saveScore(entry);
          return { ok: true, game: toPublicView(next) };
        }

        default:
          return refuse('invalid_option', `Unknown operation "${operation}".`);
      }
    } catch (error) {
      // A rule of the game refused the action. The state did not change.
      if (error instanceof GameError) return refuse(error.code, error.message);
      console.error('Game operation failed', { operation, error });
      return refuse('server_error', 'The server could not complete the action. Try again.');
    }
  };
