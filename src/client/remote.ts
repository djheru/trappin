import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';
import type { PublicGameState, ScoreEntry } from '../engine';
import type { GameClient, Result } from './types';

// Online play. The server runs the engine and keeps the game and the scores.

type Reply = { ok: true; game: PublicGameState | null } | { ok: false; code: string; message: string };

/** JSON values can arrive as text or as objects. Accept both. */
function toReply(data: unknown, errors?: readonly { message: string }[]): Reply {
  if (errors?.length) return { ok: false, code: 'server_error', message: errors[0].message };
  let value = data;
  for (let pass = 0; pass < 2 && typeof value === 'string'; pass += 1) {
    try {
      value = JSON.parse(value);
    } catch {
      break;
    }
  }
  if (value && typeof value === 'object' && 'ok' in value) return value as Reply;
  return { ok: false, code: 'server_error', message: 'The server sent an answer that the game cannot read.' };
}

function toResult(reply: Reply): Result {
  if (!reply.ok) return reply;
  if (!reply.game) return { ok: false, code: 'no_game', message: 'Start a new game first.' };
  return { ok: true, game: reply.game };
}

const unreachable: Result = {
  ok: false,
  code: 'network',
  message: 'The server did not answer. Check your connection and try again.',
};

export function createRemoteClient(playerId: string, playerName: string): GameClient {
  const api = generateClient<Schema>();

  const toEntries = (rows: readonly Schema['Score']['type'][]): ScoreEntry[] =>
    rows.map((row) => ({
      playerId: row.playerId,
      playerName: row.playerName,
      score: row.score,
      maxDays: row.maxDays,
      daysPlayed: row.daysPlayed,
      homeCityId: row.homeCityId,
      finishedAt: row.finishedAt,
    }));

  return {
    mode: 'online',
    playerName,

    async resume() {
      const { data, errors } = await api.queries.currentGame();
      const reply = toReply(data, errors);
      return reply.ok && reply.game?.status === 'active' ? reply.game : null;
    },

    async start(choices) {
      try {
        const { data, errors } = await api.mutations.startGame({
          playerName,
          maxDays: choices.maxDays,
          startCityId: choices.startCityId,
        });
        return toResult(toReply(data, errors));
      } catch {
        return unreachable;
      }
    },

    async act(action) {
      try {
        const { data, errors } = await api.mutations.takeAction({ action: JSON.stringify(action) });
        return toResult(toReply(data, errors));
      } catch {
        return unreachable;
      }
    },

    async scores(maxDays) {
      const highestFirst = { sortDirection: 'DESC', limit: 10 } as const;
      const [mine, everyone] = await Promise.all([
        api.models.Score.scoresByPlayer({ playerBoard: `${playerId}#${maxDays}` }, highestFirst),
        api.models.Score.scoresByLength({ maxDays }, highestFirst),
      ]);
      return { mine: toEntries(mine.data), everyone: toEntries(everyone.data) };
    },
  };
}
