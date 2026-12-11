import { describe, expect, it } from 'vitest';
import { createLocalClient } from '../src/client/local';
import { restartChoices } from '../src/client/restart';
import type { Result } from '../src/client/types';
import { CONFIG, type PublicGameState } from '../src/engine';

// These tests run without a browser. The guest client keeps the game in
// memory when browser storage is not available.

function gameOf(result: Result): PublicGameState {
  if (!result.ok) throw new Error(`Expected a game, got "${result.message}".`);
  return result.game;
}

describe('restart choices', () => {
  it('keeps the game length and the player name', () => {
    const choices = restartChoices({ maxDays: 60, homeCityId: 'phoenix' }, 'Philip');
    expect(choices).toEqual({ playerName: 'Philip', maxDays: 60, startCityId: 'phoenix' });
  });

  it('uses the home city, not the city where the player is now', async () => {
    const client = createLocalClient();
    gameOf(await client.start({ playerName: 'Philip', maxDays: 60, startCityId: 'phoenix' }));
    const away = gameOf(await client.act({ type: 'travel', cityId: 'los-angeles' }));
    expect(away.cityId).toBe('los-angeles');

    expect(restartChoices(away, client.playerName).startCityId).toBe('phoenix');
  });
});

describe('restart of a game', () => {
  it('replaces a game in progress with a new game on day 1 with the same options', async () => {
    const client = createLocalClient();
    gameOf(await client.start({ playerName: 'Philip', maxDays: 90, startCityId: 'denver' }));
    gameOf(await client.act({ type: 'borrow', amount: 1000 }));
    const later = gameOf(await client.act({ type: 'move', districtId: 'baker' }));
    expect(later.day).toBe(2);
    expect(later.debt).toBeGreaterThan(CONFIG.startingDebt);

    const restarted = gameOf(await client.start(restartChoices(later, client.playerName)));

    expect(restarted.day).toBe(1);
    expect(restarted.maxDays).toBe(90);
    expect(restarted.homeCityId).toBe('denver');
    expect(restarted.cityId).toBe('denver');
    expect(restarted.districtId).toBe(restarted.homeDistrictId);
    expect(restarted.cash).toBe(CONFIG.startingCash);
    expect(restarted.debt).toBe(CONFIG.startingDebt);
    expect(restarted.status).toBe('active');
    expect(client.playerName).toBe('Philip');
    expect(await client.resume()).toEqual(restarted);
  });

  it('starts a new game after the game is over', async () => {
    const client = createLocalClient();
    gameOf(await client.start({ playerName: 'Philip', maxDays: 30, startCityId: 'miami' }));
    const finished = gameOf(await client.act({ type: 'finish' }));
    expect(finished.status).toBe('finished');

    const restarted = gameOf(await client.start(restartChoices(finished, client.playerName)));

    expect(restarted.status).toBe('active');
    expect(restarted.day).toBe(1);
    expect(restarted.maxDays).toBe(30);
    expect(restarted.homeCityId).toBe('miami');
  });
});
