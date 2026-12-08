import { randomInt } from 'node:crypto';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/game';
import type { Schema } from '../../data/resource';
import type { GameState } from '../../../src/engine';
import { createGameHandler, fromJson, type GameStore } from './operations';

// This file connects the game operations to the Amplify data tables.
// The operations are in operations.ts.

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

/** A seed is a whole number from 0 to 2^32 - 1. */
const SEED_LIMIT = 2 ** 32;

const store: GameStore = {
  load: async (playerId) => {
    const { data, errors } = await client.models.Game.get({ playerId });
    if (errors?.length) throw new Error(errors[0].message);
    if (!data) return null;
    return {
      playerName: data.playerName,
      state: (fromJson(data.state) as GameState | undefined) ?? null,
    };
  },

  save: async (playerId, playerName, state, exists) => {
    const record = { playerId, playerName, state: JSON.stringify(state) };
    const { errors } = exists
      ? await client.models.Game.update(record)
      : await client.models.Game.create(record);
    if (errors?.length) throw new Error(errors[0].message);
  },

  saveScore: async (entry) => {
    const { errors } = await client.models.Score.create({
      ...entry,
      playerBoard: `${entry.playerId}#${entry.maxDays}`,
    });
    if (errors?.length) throw new Error(errors[0].message);
  },
};

export const handler = createGameHandler({
  store,
  newSeed: () => randomInt(SEED_LIMIT),
  now: () => new Date(),
});
