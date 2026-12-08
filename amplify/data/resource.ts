import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { gameFunction } from '../functions/game/resource';

// The browser never reads or writes game state directly. It calls
// startGame, takeAction, and currentGame. The function runs the game engine
// and returns the public view of the state, without the random seed.

const schema = a
  .schema({
    // One record for each player: the game that the player is in now.
    Game: a
      .model({
        playerId: a.id().required(),
        playerName: a.string().required(),
        // The full engine state, with the seed. Server only.
        state: a.json().required(),
      })
      .identifier(['playerId'])
      // No player is in this group. The rule keeps browsers out of the
      // table. The function gets its access from the schema rule below.
      .authorization((allow) => [allow.group('administrators')]),

    // One record for each finished game.
    Score: a
      .model({
        playerId: a.string().required(),
        playerName: a.string().required(),
        // A float, because the GraphQL integer type stops at about 2.1 billion.
        score: a.float().required(),
        maxDays: a.integer().required(),
        daysPlayed: a.integer().required(),
        homeCityId: a.string().required(),
        finishedAt: a.datetime().required(),
        // "<player id>#<game length>". Key for the "your top 10" list.
        playerBoard: a.string().required(),
      })
      .secondaryIndexes((index) => [
        index('maxDays').sortKeys(['score']).queryField('scoresByLength'),
        index('playerBoard').sortKeys(['score']).queryField('scoresByPlayer'),
      ])
      // Signed-in players can read scores. Only the function can write them.
      .authorization((allow) => [allow.authenticated().to(['read'])]),

    startGame: a
      .mutation()
      .arguments({
        playerName: a.string().required(),
        maxDays: a.integer(),
        startCityId: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(gameFunction)),

    takeAction: a
      .mutation()
      .arguments({
        action: a.json().required(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(gameFunction)),

    currentGame: a
      .query()
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(gameFunction)),
  })
  .authorization((allow) => [allow.resource(gameFunction)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
