import type { PublicGameState } from '../engine';
import type { NewGameChoices } from './types';

/**
 * The choices that start a new game with the options of the given game:
 * the same length and the same home city. The player can be in a different
 * city at this time, so the home city is the one to use.
 */
export const restartChoices = (
  game: Pick<PublicGameState, 'maxDays' | 'homeCityId'>,
  playerName: string,
): NewGameChoices => ({
  playerName,
  maxDays: game.maxDays,
  startCityId: game.homeCityId,
});
