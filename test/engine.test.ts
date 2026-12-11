import { describe, expect, it } from 'vitest';
import {
  CITIES,
  CONFIG,
  DRUGS,
  GameError,
  applyAction,
  createGame,
  daysInCity,
  freeSpace,
  isAtBank,
  nextRandom,
  policeChance,
  policeChanceOfNextMove,
  priceSwingChances,
  rankScores,
  score,
  toPublicView,
  toScoreEntry,
  travelQuote,
  usedSpace,
  type Action,
  type DrugId,
  type GameErrorCode,
  type GameState,
  type ScoreEntry,
} from '../src/engine';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** A quiet state with known prices, for tests that must not depend on luck. */
function fixedState(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createGame({ seed: 1 }),
    market: { weed: 500, cocaine: 20000, ludes: 20 },
    log: [],
    ...overrides,
  };
}

function expectError(run: () => unknown, code: GameErrorCode): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(GameError);
    expect((error as GameError).code).toBe(code);
    return;
  }
  throw new Error(`Expected a GameError with code "${code}".`);
}

function firstProduct(state: GameState): DrugId {
  return Object.keys(state.market)[0] as DrugId;
}

describe('new game', () => {
  it('starts with the configured values', () => {
    const game = createGame({ seed: 42 });
    expect(game.day).toBe(1);
    expect(game.maxDays).toBe(CONFIG.defaultDays);
    expect(game.cash).toBe(CONFIG.startingCash);
    expect(game.debt).toBe(CONFIG.startingDebt);
    expect(game.capacity).toBe(CONFIG.startingCapacity);
    expect(game.cityId).toBe('new-york');
    expect(game.districtId).toBe('bronx');
    expect(game.homeCityId).toBe('new-york');
    expect(game.homeDistrictId).toBe('bronx');
    expect(game.status).toBe('active');
    expect(game.pending).toBeNull();
    expect(Object.keys(game.market).length).toBeGreaterThanOrEqual(
      CONFIG.minimumProductsAvailable,
    );
  });

  it('accepts a start city and a game length', () => {
    const game = createGame({ seed: 7, startCityId: 'phoenix', maxDays: 60 });
    expect(game.cityId).toBe('phoenix');
    expect(game.homeCityId).toBe('phoenix');
    expect(game.homeDistrictId).toBe('downtown');
    expect(game.maxDays).toBe(60);
  });

  it('rejects bad options', () => {
    expectError(() => createGame({ seed: 1, maxDays: 2 }), 'invalid_option');
    expectError(() => createGame({ seed: 1.5 }), 'invalid_option');
    expectError(() => createGame({ seed: 1, startCityId: 'atlantis' }), 'unknown_place');
  });
});

describe('repeatable results', () => {
  const actions: Action[] = [
    { type: 'move', districtId: 'brooklyn' },
    { type: 'move', districtId: 'queens' },
    { type: 'move', districtId: 'manhattan' },
  ];

  function play(seed: number): GameState {
    let game = createGame({ seed });
    for (const action of actions) {
      if (game.status !== 'active') break;
      if (game.pending?.kind === 'police') game = applyAction(game, { type: 'surrender' });
      if (game.pending) game = applyAction(game, { type: 'declineOffer' });
      game = applyAction(game, action);
    }
    return game;
  }

  it('gives the same game for the same seed and actions', () => {
    expect(play(12345)).toEqual(play(12345));
  });

  it('gives a different game for a different seed', () => {
    expect(play(12345).market).not.toEqual(play(54321).market);
  });

  it('produces random values from 0 up to 1', () => {
    let state = 99;
    for (let count = 0; count < 1000; count += 1) {
      const result = nextRandom(state);
      expect(result.value).toBeGreaterThanOrEqual(0);
      expect(result.value).toBeLessThan(1);
      state = result.state;
    }
  });
});

describe('state is never changed in place', () => {
  it('leaves the input state as it was', () => {
    const game = deepFreeze(fixedState());
    const next = applyAction(game, { type: 'buy', drug: 'weed', quantity: 2 });
    expect(next).not.toBe(game);
    expect(game.cash).toBe(CONFIG.startingCash);
    expect(next.cash).toBe(CONFIG.startingCash - 1000);
  });

  it('does not change the state when an action fails', () => {
    const game = deepFreeze(fixedState());
    expectError(() => applyAction(game, { type: 'buy', drug: 'cocaine', quantity: 1 }), 'not_enough_cash');
    expect(game.inventory).toEqual({});
  });
});

describe('trading', () => {
  it('buys and sells at the market price', () => {
    let game = fixedState();
    game = applyAction(game, { type: 'buy', drug: 'weed', quantity: 3 });
    expect(game.cash).toBe(500);
    expect(game.inventory.weed).toBe(3);
    game = applyAction(game, { type: 'sell', drug: 'weed', quantity: 3 });
    expect(game.cash).toBe(2000);
    expect(game.inventory.weed).toBeUndefined();
  });

  it('enforces cash, space, stock, and availability', () => {
    const game = fixedState();
    expectError(() => applyAction(game, { type: 'buy', drug: 'weed', quantity: 5 }), 'not_enough_cash');
    expectError(() => applyAction(game, { type: 'buy', drug: 'ludes', quantity: 101 }), 'not_enough_cash');
    expectError(
      () => applyAction({ ...game, cash: 1_000_000 }, { type: 'buy', drug: 'ludes', quantity: 101 }),
      'not_enough_space',
    );
    expectError(() => applyAction(game, { type: 'sell', drug: 'weed', quantity: 1 }), 'not_enough_stock');
    expectError(() => applyAction(game, { type: 'buy', drug: 'heroin', quantity: 1 }), 'not_traded_here');
    expectError(
      () => applyAction({ ...game, inventory: { heroin: 1 } }, { type: 'sell', drug: 'heroin', quantity: 1 }),
      'not_traded_here',
    );
  });

  it('rejects bad quantities and unknown products', () => {
    const game = fixedState();
    for (const quantity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expectError(() => applyAction(game, { type: 'buy', drug: 'weed', quantity }), 'invalid_amount');
    }
    expectError(
      () => applyAction(game, { type: 'buy', drug: 'oregano' as DrugId, quantity: 1 }),
      'unknown_drug',
    );
  });

  it('lets the player dump stock that nobody buys', () => {
    const game = applyAction(fixedState({ inventory: { heroin: 4 } }), {
      type: 'dump',
      drug: 'heroin',
      quantity: 3,
    });
    expect(game.inventory.heroin).toBe(1);
    expect(game.cash).toBe(CONFIG.startingCash);
  });
});

describe('lender and bank', () => {
  it('repays, borrows, deposits, and withdraws in the home district', () => {
    let game = fixedState();
    game = applyAction(game, { type: 'repay', amount: 500 });
    expect(game.cash).toBe(1500);
    expect(game.debt).toBe(5000);
    game = applyAction(game, { type: 'borrow', amount: 1000 });
    expect(game.cash).toBe(2500);
    expect(game.debt).toBe(6000);
    game = applyAction(game, { type: 'deposit', amount: 2500 });
    expect(game.cash).toBe(0);
    expect(game.bank).toBe(2500);
    game = applyAction(game, { type: 'withdraw', amount: 100 });
    expect(game.cash).toBe(100);
    expect(game.bank).toBe(2400);
  });

  it('enforces the limits', () => {
    const game = fixedState();
    expectError(() => applyAction(game, { type: 'repay', amount: 6000 }), 'invalid_amount');
    expectError(() => applyAction(game, { type: 'repay', amount: 2001 }), 'not_enough_cash');
    expectError(() => applyAction(game, { type: 'borrow', amount: CONFIG.maximumDebt }), 'limit_reached');
    expectError(() => applyAction(game, { type: 'deposit', amount: 2001 }), 'not_enough_cash');
    expectError(() => applyAction(game, { type: 'withdraw', amount: 1 }), 'not_enough_cash');
  });

  it('is not available in other districts of the home city', () => {
    const game = fixedState({ districtId: 'brooklyn', bank: 500 });
    expect(isAtBank(game)).toBe(false);
    expectError(() => applyAction(game, { type: 'repay', amount: 1 }), 'no_services_here');
    expectError(() => applyAction(game, { type: 'deposit', amount: 1 }), 'no_bank_here');
    expectError(() => applyAction(game, { type: 'withdraw', amount: 1 }), 'no_bank_here');
  });

  it('has the lender in other cities, but the bank only at home', () => {
    const away = fixedState({ cityId: 'miami', districtId: 'downtown', bank: 500 });
    expect(applyAction(away, { type: 'repay', amount: 100 }).debt).toBe(5400);
    expect(applyAction(away, { type: 'borrow', amount: 100 }).debt).toBe(5600);
    expectError(() => applyAction(away, { type: 'deposit', amount: 1 }), 'no_bank_here');
    expectError(() => applyAction(away, { type: 'withdraw', amount: 1 }), 'no_bank_here');
  });

  it('uses the start district as the bank for a game that starts in a different city', () => {
    const game = createGame({ seed: 9, startCityId: 'miami' });
    expect(isAtBank(game)).toBe(true);
    expect(applyAction(game, { type: 'deposit', amount: 100 }).bank).toBe(100);
  });

  it('keeps bank money safe from a police fine and still pays interest away from home', () => {
    const stopped = fixedState({
      districtId: 'queens',
      cash: 1000,
      bank: 1000,
      pending: { kind: 'police', officers: 1, officersAtStart: 1 },
    });
    const fined = applyAction(stopped, { type: 'surrender' });
    expect(fined.cash).toBe(800);
    expect(fined.bank).toBe(1000);
    const nextDay = applyAction(fined, { type: 'move', districtId: 'brooklyn' });
    expect(nextDay.bank).toBe(1050);
  });
});

describe('movement', () => {
  it('uses one day for a local move and adds interest', () => {
    const game = applyAction(fixedState({ bank: 1000 }), { type: 'move', districtId: 'queens' });
    expect(game.day).toBe(2);
    expect(game.districtId).toBe('queens');
    expect(game.debt).toBe(6050);
    expect(game.bank).toBe(1050);
  });

  it('rejects a move to the current or an unknown district', () => {
    const game = fixedState();
    expectError(() => applyAction(game, { type: 'move', districtId: 'bronx' }), 'already_here');
    expectError(() => applyAction(game, { type: 'move', districtId: 'venice' }), 'unknown_place');
  });

  it('charges a fare and uses more days for a long trip', () => {
    const quote = travelQuote('new-york', 'los-angeles');
    expect(quote.days).toBe(3);
    expect(quote.miles).toBeGreaterThan(2400);
    expect(quote.miles).toBeLessThan(2500);

    const game = applyAction(fixedState(), { type: 'travel', cityId: 'los-angeles' });
    expect(game.cityId).toBe('los-angeles');
    expect(game.districtId).toBe('downtown');
    expect(game.day).toBe(1 + quote.days);
    // A mugging or a fight can change cash after arrival, so only check the top limit.
    expect(game.cash).toBeLessThanOrEqual(CONFIG.startingCash - quote.fare);
  });

  it('gives the same quote in both directions and at least one day for every pair', () => {
    for (const from of CITIES) {
      for (const to of CITIES) {
        if (from.id === to.id) continue;
        const quote = travelQuote(from.id, to.id);
        expect(quote).toEqual(travelQuote(to.id, from.id));
        expect(quote.days).toBeGreaterThanOrEqual(1);
        expect(quote.fare).toBeGreaterThan(CONFIG.fareBase);
      }
    }
  });

  it('rejects travel without the fare or without the time', () => {
    expectError(() => applyAction(fixedState({ cash: 10 }), { type: 'travel', cityId: 'miami' }), 'not_enough_cash');
    expectError(() => applyAction(fixedState({ day: 29 }), { type: 'travel', cityId: 'los-angeles' }), 'not_enough_time');
    expectError(() => applyAction(fixedState(), { type: 'travel', cityId: 'new-york' }), 'already_here');
  });

  it('stops movement on the last day and lets the player finish', () => {
    const lastDay = fixedState({ day: 30, cash: 9000, bank: 1000, debt: 4000 });
    expectError(() => applyAction(lastDay, { type: 'move', districtId: 'queens' }), 'not_enough_time');
    const finished = applyAction(lastDay, { type: 'finish' });
    expect(finished.status).toBe('finished');
    expect(score(finished)).toBe(6000);
    expectError(() => applyAction(finished, { type: 'finish' }), 'game_over');
  });
});

describe('offers', () => {
  const coat = fixedState({ pending: { kind: 'coat', price: 300, capacityGain: 20 } });
  const gun = fixedState({ pending: { kind: 'gun', price: 400 } });

  it('blocks other actions until the player answers', () => {
    expectError(() => applyAction(coat, { type: 'buy', drug: 'weed', quantity: 1 }), 'must_answer_offer');
  });

  it('adds capacity or a gun on acceptance', () => {
    const withCoat = applyAction(coat, { type: 'acceptOffer' });
    expect(withCoat.capacity).toBe(120);
    expect(withCoat.cash).toBe(1700);
    expect(withCoat.pending).toBeNull();

    const withGun = applyAction(gun, { type: 'acceptOffer' });
    expect(withGun.guns).toBe(1);
    expect(withGun.cash).toBe(1600);
  });

  it('changes nothing on refusal and rejects acceptance without the cash', () => {
    const declined = applyAction(coat, { type: 'declineOffer' });
    expect(declined.capacity).toBe(100);
    expect(declined.cash).toBe(2000);
    expect(declined.pending).toBeNull();
    expectError(() => applyAction({ ...gun, cash: 100 }, { type: 'acceptOffer' }), 'not_enough_cash');
  });

  it('rejects an answer when nothing is pending', () => {
    expectError(() => applyAction(fixedState(), { type: 'acceptOffer' }), 'nothing_pending');
    expectError(() => applyAction(fixedState(), { type: 'run' }), 'nothing_pending');
  });
});

describe('police', () => {
  const stopped = (overrides: Partial<GameState> = {}) =>
    fixedState({
      pending: { kind: 'police', officers: 2, officersAtStart: 2 },
      inventory: { weed: 10 },
      ...overrides,
    });

  it('blocks other actions', () => {
    expectError(() => applyAction(stopped(), { type: 'sell', drug: 'weed', quantity: 1 }), 'must_answer_police');
    expectError(() => applyAction(stopped(), { type: 'finish' }), 'must_answer_police');
  });

  it('takes the stock and a fine on surrender', () => {
    const game = applyAction(stopped(), { type: 'surrender' });
    expect(game.inventory).toEqual({});
    expect(game.cash).toBe(1600);
    expect(game.pending).toBeNull();
  });

  it('needs a gun to fight', () => {
    expectError(() => applyAction(stopped(), { type: 'fight' }), 'no_gun');
  });

  it('always ends: the player escapes, wins, or dies', () => {
    for (const answer of ['run', 'fight'] as const) {
      for (let seed = 1; seed <= 200; seed += 1) {
        let game = stopped({ randomState: seed, guns: 2 });
        let rounds = 0;
        while (game.pending && game.status === 'active') {
          game = applyAction(game, { type: answer });
          rounds += 1;
          expect(rounds).toBeLessThan(500);
        }
        expect(game.pending).toBeNull();
        expect(game.health).toBeGreaterThanOrEqual(0);
        if (game.status === 'dead') expect(game.health).toBe(0);
        if (answer === 'fight' && game.status === 'active') {
          expect(game.cash).toBeGreaterThan(CONFIG.startingCash);
        }
      }
    }
  });
});

describe('police heat', () => {
  /** The chance of police on a district move before this rule existed. */
  const OLD_MOVE_CHANCE = 0.07;
  const fullHeat = CONFIG.policeDaysToFullHeat;
  /** A player with an empty coat who arrived in the city the given number of days ago. */
  const after = (days: number, overrides: Partial<GameState> = {}): GameState =>
    fixedState({ day: 20, cityArrivalDay: 20 - days, ...overrides });

  it('counts the days in a city from the day of arrival', () => {
    let game = createGame({ seed: 11 });
    expect(daysInCity(game)).toBe(0);
    for (const [index, districtId] of ['brooklyn', 'queens', 'manhattan'].entries()) {
      if (game.pending?.kind === 'police') game = applyAction(game, { type: 'surrender' });
      if (game.pending) game = applyAction(game, { type: 'declineOffer' });
      game = applyAction(game, { type: 'move', districtId });
      expect(daysInCity(game)).toBe(index + 1);
    }
  });

  it('starts the count again when the player travels to a different city', () => {
    const arrived = applyAction(after(9), { type: 'travel', cityId: 'chicago' });
    expect(arrived.cityId).toBe('chicago');
    expect(arrived.cityArrivalDay).toBe(arrived.day);
    expect(daysInCity(arrived)).toBe(0);
  });

  it('is a little less likely than before on arrival in a city', () => {
    expect(policeChance(after(0))).toBeCloseTo(CONFIG.policeChanceOnArrivalInCity);
    expect(policeChance(after(0))).toBeLessThan(OLD_MOVE_CHANCE);
    expect(policeChance(after(0))).toBeGreaterThan(0);
  });

  it('grows each day in the city, slowly at first and then quickly', () => {
    for (let days = 1; days <= fullHeat; days += 1) {
      expect(policeChance(after(days))).toBeGreaterThan(policeChance(after(days - 1)));
    }
    const half = Math.floor(fullHeat / 2);
    const firstHalf = policeChance(after(half)) - policeChance(after(0));
    const secondHalf = policeChance(after(fullHeat)) - policeChance(after(half));
    expect(firstHalf).toBeLessThan(secondHalf / 2);
  });

  it('brings police on every move after the full number of days', () => {
    expect(CONFIG.policeDaysToFullHeat).toBe(14);
    for (const days of [fullHeat, fullHeat + 1, fullHeat + 30]) {
      expect(policeChance(after(days))).toBe(1);
    }
  });

  it('adds the load of the coat, and is never more than 1', () => {
    const full = { inventory: { weed: 100 }, capacity: 100 };
    const halfFull = { inventory: { weed: 50 }, capacity: 100 };
    expect(policeChance(after(3, full))).toBeCloseTo(
      policeChance(after(3)) + CONFIG.policeChanceAddedWhenFullyLoaded,
    );
    expect(policeChance(after(3, halfFull))).toBeCloseTo(
      policeChance(after(3)) + CONFIG.policeChanceAddedWhenFullyLoaded / 2,
    );
    expect(policeChance(after(fullHeat, full))).toBe(1);
  });

  it('shows the chance for the next move, which is one day later', () => {
    expect(policeChanceOfNextMove(after(5))).toBe(policeChance(after(6)));
  });

  it('stops the player at those rates on arrival in a district', () => {
    const MOVES = 4000;
    const TOLERANCE = 0.25;
    for (const days of [1, 8, 11, fullHeat]) {
      let stops = 0;
      for (let seed = 1; seed <= MOVES; seed += 1) {
        // The move takes one day, so the player arrives with the given number of days in the city.
        const moved = applyAction(after(days - 1, { randomState: seed }), {
          type: 'move',
          districtId: 'brooklyn',
        });
        expect(daysInCity(moved)).toBe(days);
        if (moved.pending?.kind === 'police') stops += 1;
      }
      const expected = policeChance(after(days));
      expect(stops / MOVES).toBeGreaterThanOrEqual(expected * (1 - TOLERANCE));
      expect(stops / MOVES).toBeLessThanOrEqual(Math.min(1, expected * (1 + TOLERANCE)));
    }
  });

  it('uses the low chance of a new city on arrival from a city where the heat was full', () => {
    const MOVES = 4000;
    const TOLERANCE = 0.25;
    let stops = 0;
    for (let seed = 1; seed <= MOVES; seed += 1) {
      const arrived = applyAction(after(fullHeat, { randomState: seed }), {
        type: 'travel',
        cityId: 'chicago',
      });
      if (arrived.pending?.kind === 'police') stops += 1;
    }
    const expected = CONFIG.policeChanceOnArrivalInCity;
    expect(stops / MOVES).toBeGreaterThan(expected * (1 - TOLERANCE));
    expect(stops / MOVES).toBeLessThan(expected * (1 + TOLERANCE));
  });

  it('treats a game that was saved before this rule as an arrival today', () => {
    const { cityArrivalDay: _removed, ...saved } = fixedState({ day: 10 });
    expect(daysInCity(saved)).toBe(0);
    expect(policeChanceOfNextMove(saved)).toBeLessThan(OLD_MOVE_CHANCE);

    const moved = applyAction(saved, { type: 'move', districtId: 'brooklyn' });
    expect(moved.cityArrivalDay).toBe(10);
    expect(daysInCity(moved)).toBe(1);

    const bought = applyAction({ ...saved, pending: null }, { type: 'buy', drug: 'ludes', quantity: 1 });
    expect(bought.cityArrivalDay).toBe(10);
  });

  it('keeps the day of arrival in the public view, for the heat on the screen', () => {
    const view = toPublicView(after(4));
    expect(daysInCity(view)).toBe(4);
  });
});

describe('public view', () => {
  it('hides the seed and the random state', () => {
    const view = toPublicView(createGame({ seed: 5 }));
    expect(view).not.toHaveProperty('seed');
    expect(view).not.toHaveProperty('randomState');
    expect(view).toHaveProperty('market');
  });
});

describe('complete games played by a simple automatic player', () => {
  function checkRules(game: GameState): void {
    for (const value of [game.cash, game.debt, game.bank, game.capacity, game.guns, game.health]) {
      expect(Number.isSafeInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
    expect(game.day).toBeGreaterThanOrEqual(1);
    expect(game.day).toBeLessThanOrEqual(game.maxDays);
    expect(freeSpace(game)).toBeGreaterThanOrEqual(0);
    expect(game.health).toBeLessThanOrEqual(CONFIG.startingHealth);
    for (const [drug, price] of Object.entries(game.market)) {
      expect(DRUGS.some((item) => item.id === drug)).toBe(true);
      expect(Number.isSafeInteger(price)).toBe(true);
      expect(price).toBeGreaterThan(0);
    }
    for (const quantity of Object.values(game.inventory)) {
      expect(Number.isSafeInteger(quantity)).toBe(true);
      expect(quantity).toBeGreaterThan(0);
    }
  }

  /** Sells everything it can, buys the cheapest product, then moves on. */
  function nextActions(game: GameState, choice: number): Action[] {
    if (game.pending?.kind === 'police') return [{ type: game.guns > 0 ? 'fight' : 'run' }];
    if (game.pending) {
      return [{ type: game.cash >= game.pending.price ? 'acceptOffer' : 'declineOffer' }];
    }
    const actions: Action[] = [];
    for (const [drug, quantity] of Object.entries(game.inventory)) {
      if (game.market[drug as DrugId] !== undefined) {
        actions.push({ type: 'sell', drug: drug as DrugId, quantity: quantity! });
      }
    }
    if (game.day >= game.maxDays) return [...actions, { type: 'finish' }];
    const cheapest = firstCheapest(game);
    actions.push({ type: 'buy', drug: cheapest, quantity: 1 });

    const city = CITIES.find((item) => item.id === game.cityId)!;
    const otherCities = CITIES.filter((item) => item.id !== game.cityId);
    if (choice % 4 === 0) {
      actions.push({ type: 'travel', cityId: otherCities[Math.floor(choice / 4) % otherCities.length].id });
    }
    const otherDistricts = city.districts.filter((item) => item.id !== game.districtId);
    actions.push({ type: 'move', districtId: otherDistricts[choice % otherDistricts.length].id });
    return actions;
  }

  function firstCheapest(game: GameState): DrugId {
    return (Object.entries(game.market) as [DrugId, number][]).sort((a, b) => a[1] - b[1])[0][0];
  }

  it('finishes every game with the rules intact', () => {
    const outcomes = { finished: 0, dead: 0 };
    const citiesVisited = new Set<string>();

    for (let seed = 1; seed <= 300; seed += 1) {
      let game = createGame({ seed, maxDays: seed % 2 === 0 ? 30 : 60 });
      let choiceState = seed * 7919;
      let steps = 0;

      while (game.status === 'active') {
        const roll = nextRandom(choiceState);
        choiceState = roll.state;
        const dayBefore = game.day;
        for (const action of nextActions(game, Math.floor(roll.value * 1000))) {
          try {
            game = applyAction(game, action);
          } catch (error) {
            // The automatic player sometimes tries things it cannot afford.
            if (!(error instanceof GameError)) throw error;
          }
          checkRules(game);
          // Stop this batch if the situation changed.
          if (game.pending || game.status !== 'active' || game.day !== dayBefore) break;
        }
        citiesVisited.add(game.cityId);
        steps += 1;
        expect(steps).toBeLessThan(5000);
      }

      expect(usedSpace(game)).toBeLessThanOrEqual(game.capacity);
      outcomes[game.status === 'dead' ? 'dead' : 'finished'] += 1;
    }

    expect(outcomes.finished).toBeGreaterThan(0);
    expect(citiesVisited.size).toBe(CITIES.length);
  }, 60_000);
});

describe('price spikes and crashes', () => {
  const volatile: readonly DrugId[] = CONFIG.volatileProducts;
  const usual = DRUGS.map((drug) => drug.id).filter((id) => !volatile.includes(id));
  const days = CONFIG.defaultDays;
  /** The first day on which a crash is no more likely than at the end of the game. */
  const firstUsualDay = Math.ceil(1 + (days - 1) * CONFIG.earlyCrashPeriodFraction);

  it('uses the base chances for a usual product after the early period', () => {
    for (const id of usual) {
      for (const day of [firstUsualDay, days]) {
        const chances = priceSwingChances(id, day, days);
        expect(chances.spike).toBeCloseTo(CONFIG.chancePriceSpike);
        expect(chances.crash).toBeCloseTo(CONFIG.chancePriceCrash);
      }
    }
  });

  it('gives cocaine, acid, and weed more spikes and more crashes than the other products', () => {
    expect([...volatile].sort()).toEqual(['acid', 'cocaine', 'weed']);
    expect(CONFIG.volatileChanceMultiplier).toBeGreaterThan(1);
    for (const day of [1, 2, firstUsualDay, days]) {
      const base = priceSwingChances(usual[0], day, days);
      for (const id of volatile) {
        const chances = priceSwingChances(id, day, days);
        expect(chances.spike).toBeCloseTo(base.spike * CONFIG.volatileChanceMultiplier);
        expect(chances.crash).toBeCloseTo(base.crash * CONFIG.volatileChanceMultiplier);
      }
    }
  });

  it('makes a crash most likely on day 1, then less likely each day of the early period', () => {
    expect(CONFIG.crashChanceMultiplierOnDayOne).toBeGreaterThan(1);
    for (const id of [usual[0], volatile[0]]) {
      const late = priceSwingChances(id, days, days).crash;
      expect(priceSwingChances(id, 1, days).crash).toBeCloseTo(
        late * CONFIG.crashChanceMultiplierOnDayOne,
      );
      for (let day = 2; day <= firstUsualDay; day += 1) {
        expect(priceSwingChances(id, day, days).crash).toBeLessThan(
          priceSwingChances(id, day - 1, days).crash,
        );
      }
      for (let day = firstUsualDay; day <= days; day += 1) {
        expect(priceSwingChances(id, day, days).crash).toBeCloseTo(late);
      }
    }
  });

  it('does not change the spike chance during the game', () => {
    for (const id of [usual[0], volatile[0]]) {
      const first = priceSwingChances(id, 1, days).spike;
      for (let day = 2; day <= days; day += 1) {
        expect(priceSwingChances(id, day, days).spike).toBe(first);
      }
    }
  });

  it('keeps the chances valid for every product, day, and game length', () => {
    for (const maxDays of [CONFIG.minimumDays, 30, 60, 90, CONFIG.maximumDays]) {
      for (let day = 1; day <= maxDays; day += 1) {
        for (const drug of DRUGS) {
          const chances = priceSwingChances(drug.id, day, maxDays);
          expect(chances.spike).toBeGreaterThan(0);
          expect(chances.crash).toBeGreaterThan(0);
          expect(chances.spike + chances.crash).toBeLessThan(1);
        }
      }
    }
  });

  it('opens markets with spikes and crashes at those rates', () => {
    const MARKETS = 4000;
    // The counts come from a fixed list of seeds, so the result is the same on every run.
    const TOLERANCE = 0.2;

    /** A market that opens on the given day. */
    const marketOn = (day: number, seed: number): GameState =>
      day === 1
        ? createGame({ seed })
        : applyAction(fixedState({ day: day - 1, randomState: seed }), {
            type: 'move',
            districtId: 'brooklyn',
          });

    for (const day of [1, days]) {
      for (const group of [usual, volatile]) {
        const seen = { offered: 0, spikes: 0, crashes: 0 };
        for (let seed = 1; seed <= MARKETS; seed += 1) {
          const game = marketOn(day, seed);
          for (const drug of DRUGS) {
            if (!group.includes(drug.id) || game.market[drug.id] === undefined) continue;
            seen.offered += 1;
            if (game.log.includes(`A big bust dried up the ${drug.name} supply. Prices are very high.`)) {
              seen.spikes += 1;
            }
            if (game.log.includes(`A large shipment of ${drug.name} just arrived. Prices are very low.`)) {
              seen.crashes += 1;
            }
          }
        }
        const expected = priceSwingChances(group[0], day, days);
        const spikeRate = seen.spikes / seen.offered;
        const crashRate = seen.crashes / seen.offered;
        expect(spikeRate).toBeGreaterThan(expected.spike * (1 - TOLERANCE));
        expect(spikeRate).toBeLessThan(expected.spike * (1 + TOLERANCE));
        expect(crashRate).toBeGreaterThan(expected.crash * (1 - TOLERANCE));
        expect(crashRate).toBeLessThan(expected.crash * (1 + TOLERANCE));
      }
    }
  });
});

describe('data', () => {
  it('gives every city exactly one services district, and it is the first', () => {
    for (const city of CITIES) {
      expect(city.districts.filter((district) => district.services)).toHaveLength(1);
      expect(city.districts[0].services).toBe(true);
      expect(new Set(city.districts.map((district) => district.id)).size).toBe(city.districts.length);
    }
  });

  it('uses the first product of the market in a real trade', () => {
    const game = createGame({ seed: 3 });
    const drug = firstProduct(game);
    const price = game.market[drug]!;
    if (price <= game.cash) {
      expect(applyAction(game, { type: 'buy', drug, quantity: 1 }).cash).toBe(game.cash - price);
    }
  });
});

describe('score page', () => {
  const player = { playerId: 'p1', playerName: 'Philip' };
  const when = new Date('2026-12-07T20:00:00Z');

  const entry = (overrides: Partial<ScoreEntry>): ScoreEntry => ({
    playerId: 'p1',
    playerName: 'Philip',
    score: 0,
    maxDays: 30,
    daysPlayed: 30,
    homeCityId: 'new-york',
    finishedAt: when.toISOString(),
    ...overrides,
  });

  it('makes an entry for a finished game', () => {
    const finished = applyAction(fixedState({ day: 30, cash: 9000, bank: 1000, debt: 4000 }), {
      type: 'finish',
    });
    expect(toScoreEntry(finished, player, when)).toEqual({
      playerId: 'p1',
      playerName: 'Philip',
      score: 6000,
      maxDays: 30,
      daysPlayed: 30,
      homeCityId: 'new-york',
      finishedAt: '2026-12-07T20:00:00.000Z',
    });
  });

  it('makes no entry for an active game or for a game that ended in death', () => {
    expect(toScoreEntry(fixedState(), player, when)).toBeNull();
    expect(toScoreEntry(fixedState({ status: 'dead', health: 0 }), player, when)).toBeNull();
  });

  it('returns the top 10, highest first', () => {
    const entries = Array.from({ length: 25 }, (_, index) => entry({ score: index * 100 }));
    const top = rankScores(entries);
    expect(top).toHaveLength(10);
    expect(top[0].score).toBe(2400);
    expect(top[9].score).toBe(1500);
  });

  it('filters by player and by game length', () => {
    const entries = [
      entry({ score: 500 }),
      entry({ score: 900, playerId: 'p2', playerName: 'Sam' }),
      entry({ score: 700, maxDays: 60 }),
      entry({ score: 100 }),
    ];
    expect(rankScores(entries, { playerId: 'p1' }).map((item) => item.score)).toEqual([700, 500, 100]);
    expect(rankScores(entries, { maxDays: 30 }).map((item) => item.score)).toEqual([900, 500, 100]);
    expect(rankScores(entries, { playerId: 'p1', maxDays: 30, limit: 1 })).toEqual([entries[0]]);
  });

  it('ranks the earlier game higher when two scores are equal, and does not change the input', () => {
    const later = entry({ score: 300, finishedAt: '2026-12-08T00:00:00.000Z', playerName: 'Later' });
    const earlier = entry({ score: 300, finishedAt: '2026-12-06T00:00:00.000Z', playerName: 'Earlier' });
    const entries = deepFreeze([later, earlier]);
    expect(rankScores(entries).map((item) => item.playerName)).toEqual(['Earlier', 'Later']);
  });
});
