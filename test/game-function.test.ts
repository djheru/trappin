import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGameHandler,
  type GameArguments,
  type GameFunctionEvent,
  type GameStore,
  type Reply,
  type StoredGame,
} from '../amplify/functions/game/operations';
import type { PublicGameState, ScoreEntry } from '../src/engine';

const PLAYER_ID = 'player-1';
const FIXED_SEED = 12345;
const FIXED_TIME = new Date('2026-12-08T12:00:00.000Z');

interface MemoryStore extends GameStore {
  games: Map<string, StoredGame>;
  scores: ScoreEntry[];
  /** The "exists" value of each save, in order. */
  saves: boolean[];
}

const createMemoryStore = (): MemoryStore => {
  const games = new Map<string, StoredGame>();
  const scores: ScoreEntry[] = [];
  const saves: boolean[] = [];
  return {
    games,
    scores,
    saves,
    load: async (playerId) => games.get(playerId) ?? null,
    save: async (playerId, playerName, state, exists) => {
      saves.push(exists);
      games.set(playerId, { playerName, state });
    },
    saveScore: async (entry) => {
      scores.push(entry);
    },
  };
};

/**
 * Makes the payload that the Amplify function resolver sends to the function.
 * The field list comes from the request template in
 * @aws-amplify/graphql-function-transformer. The operation name is in
 * `fieldName` at the top level. The payload has no `info` object.
 */
const amplifyEvent = (
  fieldName: string,
  args: GameArguments = {},
  playerId: string | null = PLAYER_ID,
): GameFunctionEvent => ({
  typeName: fieldName === 'currentGame' ? 'Query' : 'Mutation',
  fieldName,
  arguments: args,
  identity: playerId === null ? null : { sub: playerId },
  source: null,
  request: { headers: {} },
  prev: null,
});

const setup = (store: MemoryStore = createMemoryStore()) => ({
  store,
  handler: createGameHandler({ store, newSeed: () => FIXED_SEED, now: () => FIXED_TIME }),
});

const gameOf = (reply: Reply): PublicGameState => {
  if (!reply.ok || !reply.game) throw new Error(`Expected a game, got ${JSON.stringify(reply)}`);
  return reply.game;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('game function', () => {
  describe('startGame', () => {
    it('starts a game from the Amplify resolver payload', async () => {
      const { handler, store } = setup();

      const reply = await handler(amplifyEvent('startGame', { playerName: 'Ada', maxDays: 30 }));

      const game = gameOf(reply);
      expect(game.status).toBe('active');
      expect(game.maxDays).toBe(30);
      expect(store.games.get(PLAYER_ID)?.playerName).toBe('Ada');
      expect(store.saves).toEqual([false]);
    });

    it('does not send the seed to the player', async () => {
      const { handler, store } = setup();

      const game = gameOf(await handler(amplifyEvent('startGame', { playerName: 'Ada' })));

      expect(game).not.toHaveProperty('seed');
      expect(game).not.toHaveProperty('randomState');
      expect(store.games.get(PLAYER_ID)?.state?.seed).toBe(FIXED_SEED);
    });

    it('replaces the game that the player has', async () => {
      const { handler, store } = setup();
      await handler(amplifyEvent('startGame', { playerName: 'Ada' }));

      await handler(amplifyEvent('startGame', { playerName: 'Ada' }));

      expect(store.saves).toEqual([false, true]);
    });

    it('cleans the player name', async () => {
      const { handler, store } = setup();

      await handler(amplifyEvent('startGame', { playerName: '  A\u0007da of the long name  ' }));

      expect(store.games.get(PLAYER_ID)?.playerName).toBe('Ada of the long ');
    });

    it('refuses options that the game rules do not allow', async () => {
      const { handler, store } = setup();

      const reply = await handler(amplifyEvent('startGame', { playerName: 'Ada', startCityId: 'atlantis' }));

      expect(reply).toMatchObject({ ok: false, code: 'unknown_place' });
      expect(store.games.size).toBe(0);
    });
  });

  describe('currentGame', () => {
    it('returns null when the player has no game', async () => {
      const { handler } = setup();

      expect(await handler(amplifyEvent('currentGame'))).toEqual({ ok: true, game: null });
    });

    it('returns the game in progress', async () => {
      const { handler } = setup();
      const started = gameOf(await handler(amplifyEvent('startGame', { playerName: 'Ada' })));

      expect(gameOf(await handler(amplifyEvent('currentGame')))).toEqual(started);
    });
  });

  describe('takeAction', () => {
    it.each([
      ['an object', (action: object) => action],
      ['JSON text', (action: object) => JSON.stringify(action)],
    ])('applies an action sent as %s', async (_name, encode) => {
      const { handler, store } = setup();
      const started = gameOf(await handler(amplifyEvent('startGame', { playerName: 'Ada' })));

      const reply = await handler(amplifyEvent('takeAction', { action: encode({ type: 'deposit', amount: 1 }) }));

      const game = gameOf(reply);
      expect(game.bank).toBe(started.bank + 1);
      expect(game.cash).toBe(started.cash - 1);
      expect(store.games.get(PLAYER_ID)?.state?.bank).toBe(started.bank + 1);
    });

    it('refuses an action when the player has no game', async () => {
      const { handler } = setup();

      const reply = await handler(amplifyEvent('takeAction', { action: { type: 'finish' } }));

      expect(reply).toMatchObject({ ok: false, code: 'no_game' });
    });

    it.each([['text that is not JSON', 'buy everything'], ['a list', []], ['nothing', undefined]])(
      'refuses an action that is %s',
      async (_name, action) => {
        const { handler } = setup();
        await handler(amplifyEvent('startGame', { playerName: 'Ada' }));

        const reply = await handler(amplifyEvent('takeAction', { action }));

        expect(reply).toMatchObject({ ok: false, code: 'invalid_option' });
      },
    );

    it('returns the rule that refused the action and keeps the game', async () => {
      const { handler, store } = setup();
      const started = gameOf(await handler(amplifyEvent('startGame', { playerName: 'Ada' })));

      const reply = await handler(
        amplifyEvent('takeAction', { action: { type: 'deposit', amount: started.cash + 1 } }),
      );

      expect(reply).toMatchObject({ ok: false, code: 'not_enough_cash' });
      expect(store.saves).toEqual([false]);
    });

    it('saves the score when the game finishes', async () => {
      const { handler, store } = setup();
      await handler(amplifyEvent('startGame', { playerName: 'Ada', maxDays: 30 }));

      const game = gameOf(await handler(amplifyEvent('takeAction', { action: { type: 'finish' } })));

      expect(game.status).toBe('finished');
      expect(store.scores).toEqual([
        expect.objectContaining({
          playerId: PLAYER_ID,
          playerName: 'Ada',
          maxDays: 30,
          finishedAt: FIXED_TIME.toISOString(),
        }),
      ]);
    });
  });

  describe('requests that the function cannot serve', () => {
    it('refuses a request with no signed-in player', async () => {
      const { handler, store } = setup();

      const reply = await handler(amplifyEvent('startGame', { playerName: 'Ada' }, null));

      expect(reply).toMatchObject({ ok: false, code: 'not_signed_in' });
      expect(store.games.size).toBe(0);
    });

    it('refuses an operation that it does not know', async () => {
      const { handler } = setup();

      const reply = await handler(amplifyEvent('deleteEverything'));

      expect(reply).toMatchObject({ ok: false, code: 'invalid_option' });
    });

    it('refuses a payload that has no operation name', async () => {
      const { handler, store } = setup();
      // A direct AppSync resolver puts the name in `info.fieldName`. Amplify does not.
      const directEvent = {
        arguments: { playerName: 'Ada' },
        identity: { sub: PLAYER_ID },
        info: { fieldName: 'startGame' },
      } as unknown as GameFunctionEvent;

      const reply = await handler(directEvent);

      expect(reply).toMatchObject({ ok: false, code: 'invalid_option' });
      expect(store.games.size).toBe(0);
    });

    it('reports a storage failure as a server error and logs the cause', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const store = createMemoryStore();
      const cause = new Error('The table did not answer.');
      store.load = async () => {
        throw cause;
      };
      const { handler } = setup(store);

      const reply = await handler(amplifyEvent('currentGame'));

      expect(reply).toMatchObject({ ok: false, code: 'server_error' });
      expect(logged).toHaveBeenCalledWith(
        'Game operation failed',
        expect.objectContaining({ operation: 'currentGame', error: cause }),
      );
    });
  });
});
