import { randomInt } from 'node:crypto';
import type { AppSyncIdentityCognito, AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/game';
import type { Schema } from '../../data/resource';
import {
  GameError,
  applyAction,
  createGame,
  toPublicView,
  toScoreEntry,
  type Action,
  type GameState,
  type PublicGameState,
} from '../../../src/engine';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

type Reply =
  | { ok: true; game: PublicGameState | null }
  | { ok: false; code: string; message: string };

interface Arguments {
  playerName?: string;
  maxDays?: number | null;
  startCityId?: string | null;
  action?: unknown;
}

const refuse = (code: string, message: string): Reply => ({ ok: false, code, message });

/** JSON values can arrive as text or as objects. Accept both. */
function fromJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function cleanName(name: unknown): string {
  const text = typeof name === 'string' ? name : '';
  // Remove control characters, then limit the length.
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
  return cleaned || 'Player';
}

async function loadGame(playerId: string): Promise<GameState | null> {
  const { data, errors } = await client.models.Game.get({ playerId });
  if (errors?.length) throw new Error(errors[0].message);
  if (!data) return null;
  return (fromJson(data.state) as GameState | undefined) ?? null;
}

async function saveGame(
  playerId: string,
  playerName: string,
  state: GameState,
  exists: boolean,
): Promise<void> {
  const record = { playerId, playerName, state: JSON.stringify(state) };
  const { errors } = exists
    ? await client.models.Game.update(record)
    : await client.models.Game.create(record);
  if (errors?.length) throw new Error(errors[0].message);
}

async function saveScore(playerId: string, playerName: string, state: GameState): Promise<void> {
  const entry = toScoreEntry(state, { playerId, playerName }, new Date());
  if (!entry) return;
  const { errors } = await client.models.Score.create({
    ...entry,
    playerBoard: `${playerId}#${entry.maxDays}`,
  });
  if (errors?.length) throw new Error(errors[0].message);
}

export const handler = async (event: AppSyncResolverEvent<Arguments>): Promise<Reply> => {
  const playerId = (event.identity as AppSyncIdentityCognito | null)?.sub;
  if (!playerId) return refuse('not_signed_in', 'Sign in to play.');

  try {
    switch (event.info.fieldName) {
      case 'currentGame': {
        const state = await loadGame(playerId);
        return { ok: true, game: state ? toPublicView(state) : null };
      }

      case 'startGame': {
        const { data: existing } = await client.models.Game.get({ playerId });
        const state = createGame({
          seed: randomInt(2 ** 32),
          maxDays: event.arguments.maxDays ?? undefined,
          startCityId: event.arguments.startCityId ?? undefined,
        });
        await saveGame(playerId, cleanName(event.arguments.playerName), state, Boolean(existing));
        return { ok: true, game: toPublicView(state) };
      }

      case 'takeAction': {
        const { data: record } = await client.models.Game.get({ playerId });
        const state = record ? (fromJson(record.state) as GameState | undefined) : undefined;
        if (!record || !state) return refuse('no_game', 'Start a new game first.');

        const action = fromJson(event.arguments.action);
        if (!action || typeof action !== 'object' || Array.isArray(action)) {
          return refuse('invalid_option', 'The action is not valid.');
        }

        const next = applyAction(state, action as Action);
        await saveGame(playerId, record.playerName, next, true);
        if (next.status === 'finished') await saveScore(playerId, record.playerName, next);
        return { ok: true, game: toPublicView(next) };
      }

      default:
        return refuse('invalid_option', `Unknown operation "${event.info.fieldName}".`);
    }
  } catch (error) {
    // A rule of the game refused the action. The state did not change.
    if (error instanceof GameError) return refuse(error.code, error.message);
    console.error(error);
    return refuse('server_error', 'The server could not complete the action. Try again.');
  }
};
