import { CONFIG } from './config';
import { CITIES, DRUGS, findCity, findDrug, milesBetween } from './data';
import { nextRandom } from './random';
import type {
  Action,
  CityDefinition,
  District,
  DrugId,
  GameErrorCode,
  GameState,
  NewGameOptions,
  PriceSwingChances,
  PublicGameState,
  TravelQuote,
} from './types';

/** Thrown when an action is not permitted. The state does not change. */
export class GameError extends Error {
  readonly code: GameErrorCode;

  constructor(code: GameErrorCode, message: string) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

function fail(code: GameErrorCode, message: string): never {
  throw new GameError(code, message);
}

/** Draws random numbers and keeps the sequence position in the game state. */
class Roller {
  constructor(private readonly draft: GameState) {}

  next(): number {
    const result = nextRandom(this.draft.randomState);
    this.draft.randomState = result.state;
    return result.value;
  }

  /** A whole number from minimum to maximum, both included. */
  whole(minimum: number, maximum: number): number {
    return minimum + Math.floor(this.next() * (maximum - minimum + 1));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.whole(0, items.length - 1)];
  }
}

// ---------------------------------------------------------------------------
// Read-only helpers
// ---------------------------------------------------------------------------

export function currentCity(state: Pick<GameState, 'cityId'>): CityDefinition {
  const city = findCity(state.cityId);
  if (!city) fail('unknown_place', `Unknown city "${state.cityId}".`);
  return city;
}

export function currentDistrict(state: Pick<GameState, 'cityId' | 'districtId'>): District {
  const district = currentCity(state).districts.find((item) => item.id === state.districtId);
  if (!district) fail('unknown_place', `Unknown district "${state.districtId}".`);
  return district;
}

/** Number of units the player carries. */
export function usedSpace(state: Pick<GameState, 'inventory'>): number {
  return Object.values(state.inventory).reduce((total, quantity) => total + (quantity ?? 0), 0);
}

export function freeSpace(state: Pick<GameState, 'inventory' | 'capacity'>): number {
  return state.capacity - usedSpace(state);
}

/** Number of days since the player arrived in the current city. Zero on the day of arrival. */
export const daysInCity = (state: Pick<GameState, 'day' | 'cityArrivalDay'>): number =>
  state.day - (state.cityArrivalDay ?? state.day);

/**
 * The chance that police stop the player on arrival in a district, for a
 * player who arrives in the given state. The chance grows with the days in
 * the city and with the load in the coat.
 */
export const policeChance = (
  state: Pick<GameState, 'day' | 'cityArrivalDay' | 'inventory' | 'capacity'>,
): number => {
  const heat =
    Math.min(1, daysInCity(state) / CONFIG.policeDaysToFullHeat) ** CONFIG.policeHeatCurve;
  const chanceFromDays =
    CONFIG.policeChanceOnArrivalInCity +
    (CONFIG.policeChanceAtFullHeat - CONFIG.policeChanceOnArrivalInCity) * heat;
  const load = state.capacity > 0 ? usedSpace(state) / state.capacity : 0;
  return Math.min(1, chanceFromDays + CONFIG.policeChanceAddedWhenFullyLoaded * load);
};

/** The chance of police if the player now moves to a different district of this city. */
export const policeChanceOfNextMove = (
  state: Pick<GameState, 'day' | 'cityArrivalDay' | 'inventory' | 'capacity'>,
): number => policeChance({ ...state, day: state.day + 1 });

/** Final score. Unsold stock is worth nothing. */
export function score(state: Pick<GameState, 'cash' | 'bank' | 'debt'>): number {
  return state.cash + state.bank - state.debt;
}

/** Cost and duration of travel between two cities. */
export function travelQuote(fromCityId: string, toCityId: string): TravelQuote {
  const from = findCity(fromCityId);
  const to = findCity(toCityId);
  if (!from || !to) fail('unknown_place', 'Unknown city.');
  const miles = milesBetween(from, to);
  return {
    miles,
    days: Math.max(1, Math.ceil(miles / CONFIG.milesPerTravelDay)),
    fare: Math.round(CONFIG.fareBase + miles * CONFIG.farePerMile),
  };
}

/** Removes the values that would let a player predict future events. */
export function toPublicView(state: GameState): PublicGameState {
  const { seed: _seed, randomState: _randomState, ...publicState } = structuredClone(state);
  return publicState;
}

// ---------------------------------------------------------------------------
// New game
// ---------------------------------------------------------------------------

export function createGame(options: NewGameOptions): GameState {
  const maxDays = options.maxDays ?? CONFIG.defaultDays;
  if (
    !Number.isSafeInteger(maxDays) ||
    maxDays < CONFIG.minimumDays ||
    maxDays > CONFIG.maximumDays
  ) {
    fail(
      'invalid_option',
      `The number of days must be from ${CONFIG.minimumDays} to ${CONFIG.maximumDays}.`,
    );
  }
  if (!Number.isSafeInteger(options.seed)) {
    fail('invalid_option', 'The seed must be a whole number.');
  }
  const city = findCity(options.startCityId ?? CONFIG.defaultStartCityId);
  if (!city) fail('unknown_place', `Unknown city "${options.startCityId}".`);

  const seed = options.seed >>> 0;
  const draft: GameState = {
    version: 1,
    seed,
    randomState: seed,
    day: 1,
    maxDays,
    cityId: city.id,
    districtId: city.districts[0].id,
    homeCityId: city.id,
    homeDistrictId: city.districts[0].id,
    cityArrivalDay: 1,
    cash: CONFIG.startingCash,
    debt: CONFIG.startingDebt,
    bank: 0,
    capacity: CONFIG.startingCapacity,
    inventory: {},
    guns: 0,
    health: CONFIG.startingHealth,
    market: {},
    pending: null,
    log: [],
    status: 'active',
  };

  const roller = new Roller(draft);
  draft.log.push(
    `Day 1 of ${maxDays}. You are in ${city.districts[0].name}, ${city.name}, with ` +
      `$${draft.cash} in cash and a $${draft.debt} debt to the lender.`,
  );
  generateMarket(draft, roller);
  return draft;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Applies one player action and returns the new state.
 * The state that you pass in is never changed.
 * Throws a GameError if the action is not permitted.
 */
export function applyAction(state: GameState, action: Action): GameState {
  if (state.status !== 'active') fail('game_over', 'This game is over.');

  const draft = structuredClone(state);
  draft.log = [];
  // A game that was saved before the engine counted the days in a city.
  draft.cityArrivalDay ??= draft.day;
  const roller = new Roller(draft);

  if (draft.pending?.kind === 'police') {
    resolvePolice(draft, roller, action);
    return draft;
  }
  if (draft.pending) {
    resolveOffer(draft, action);
    return draft;
  }

  switch (action.type) {
    case 'buy':
      buy(draft, action.drug, action.quantity);
      break;
    case 'sell':
      sell(draft, action.drug, action.quantity);
      break;
    case 'dump':
      dump(draft, action.drug, action.quantity);
      break;
    case 'move':
      move(draft, roller, action.districtId);
      break;
    case 'travel':
      travel(draft, roller, action.cityId);
      break;
    case 'repay':
      repay(draft, action.amount);
      break;
    case 'borrow':
      borrow(draft, action.amount);
      break;
    case 'deposit':
      deposit(draft, action.amount);
      break;
    case 'withdraw':
      withdraw(draft, action.amount);
      break;
    case 'finish': {
      draft.status = 'finished';
      const total = score(draft);
      draft.log.push(
        `You are out of the game. Final score: ${total < 0 ? '-' : ''}$${Math.abs(total)}.`,
      );
      break;
    }
    case 'acceptOffer':
    case 'declineOffer':
    case 'run':
    case 'fight':
    case 'surrender':
      fail('nothing_pending', 'There is nothing to answer at this time.');
    // eslint-disable-next-line no-fallthrough
    default:
      fail('invalid_option', 'Unknown action.');
  }
  return draft;
}

function requireWholeAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    fail('invalid_amount', `The ${label} must be a whole number greater than zero.`);
  }
}

function requireDrug(id: string) {
  const drug = findDrug(id);
  if (!drug) fail('unknown_drug', `Unknown product "${id}".`);
  return drug;
}

/** True if the player is in the home district, where the bank is. */
export function isAtBank(
  state: Pick<GameState, 'cityId' | 'districtId' | 'homeCityId' | 'homeDistrictId'>,
): boolean {
  return state.cityId === state.homeCityId && state.districtId === state.homeDistrictId;
}

/** Name of the home district and city, for messages. */
export function bankLocation(state: Pick<GameState, 'homeCityId' | 'homeDistrictId'>): string {
  const home = { cityId: state.homeCityId, districtId: state.homeDistrictId };
  return `${currentDistrict(home).name}, ${currentCity(home).name}`;
}

function requireBank(draft: GameState): void {
  if (!isAtBank(draft)) {
    fail('no_bank_here', `Your bank is in ${bankLocation(draft)}. Go there to use it.`);
  }
}

function requireServices(draft: GameState): void {
  if (!currentDistrict(draft).services) {
    const hub = currentCity(draft).districts.find((district) => district.services);
    fail(
      'no_services_here',
      `The lender is not in this district. Go to ${hub?.name ?? 'the main district'}.`,
    );
  }
}

// --- Trading ---------------------------------------------------------------

function buy(draft: GameState, drugId: DrugId, quantity: number): void {
  const drug = requireDrug(drugId);
  requireWholeAmount(quantity, 'quantity');
  const price = draft.market[drug.id];
  if (price === undefined) fail('not_traded_here', `Nobody sells ${drug.name} here today.`);
  const cost = price * quantity;
  if (cost > draft.cash) fail('not_enough_cash', `You need $${cost} and you have $${draft.cash}.`);
  if (quantity > freeSpace(draft)) {
    fail('not_enough_space', `You have space for ${freeSpace(draft)} more units.`);
  }
  draft.cash -= cost;
  draft.inventory[drug.id] = (draft.inventory[drug.id] ?? 0) + quantity;
  draft.log.push(`You bought ${quantity} ${drug.name} for $${cost}.`);
}

function sell(draft: GameState, drugId: DrugId, quantity: number): void {
  const drug = requireDrug(drugId);
  requireWholeAmount(quantity, 'quantity');
  const price = draft.market[drug.id];
  if (price === undefined) fail('not_traded_here', `Nobody buys ${drug.name} here today.`);
  removeStock(draft, drug.id, drug.name, quantity);
  const income = price * quantity;
  draft.cash += income;
  draft.log.push(`You sold ${quantity} ${drug.name} for $${income}.`);
}

function dump(draft: GameState, drugId: DrugId, quantity: number): void {
  const drug = requireDrug(drugId);
  requireWholeAmount(quantity, 'quantity');
  removeStock(draft, drug.id, drug.name, quantity);
  draft.log.push(`You dumped ${quantity} ${drug.name}.`);
}

function removeStock(draft: GameState, drugId: DrugId, name: string, quantity: number): void {
  const held = draft.inventory[drugId] ?? 0;
  if (quantity > held) fail('not_enough_stock', `You have ${held} ${name}.`);
  if (held === quantity) delete draft.inventory[drugId];
  else draft.inventory[drugId] = held - quantity;
}

// --- Lender and bank -------------------------------------------------------
// The lender has an office in the first district of every city.
// The bank is only in the home district. Money in the bank earns interest
// and is safe from muggings and police fines, but the player must go home
// to withdraw it.

function repay(draft: GameState, amount: number): void {
  requireServices(draft);
  requireWholeAmount(amount, 'amount');
  if (amount > draft.debt) fail('invalid_amount', `You owe $${draft.debt}.`);
  if (amount > draft.cash) fail('not_enough_cash', `You have $${draft.cash} in cash.`);
  draft.cash -= amount;
  draft.debt -= amount;
  draft.log.push(
    draft.debt === 0
      ? `You paid $${amount}. Your debt is cleared.`
      : `You paid $${amount}. You owe $${draft.debt}.`,
  );
}

function borrow(draft: GameState, amount: number): void {
  requireServices(draft);
  requireWholeAmount(amount, 'amount');
  if (draft.debt + amount > CONFIG.maximumDebt) {
    fail(
      'limit_reached',
      `The lender will not let your debt go above $${CONFIG.maximumDebt}. You owe $${draft.debt}.`,
    );
  }
  draft.cash += amount;
  draft.debt += amount;
  draft.log.push(`You borrowed $${amount}. You owe $${draft.debt}.`);
}

function deposit(draft: GameState, amount: number): void {
  requireBank(draft);
  requireWholeAmount(amount, 'amount');
  if (amount > draft.cash) fail('not_enough_cash', `You have $${draft.cash} in cash.`);
  draft.cash -= amount;
  draft.bank += amount;
  draft.log.push(`You deposited $${amount}. Bank balance: $${draft.bank}.`);
}

function withdraw(draft: GameState, amount: number): void {
  requireBank(draft);
  requireWholeAmount(amount, 'amount');
  if (amount > draft.bank) fail('not_enough_cash', `You have $${draft.bank} in the bank.`);
  draft.bank -= amount;
  draft.cash += amount;
  draft.log.push(`You withdrew $${amount}. Bank balance: $${draft.bank}.`);
}

// --- Movement --------------------------------------------------------------

function move(draft: GameState, roller: Roller, districtId: string): void {
  const city = currentCity(draft);
  const district = city.districts.find((item) => item.id === districtId);
  if (!district) fail('unknown_place', `${city.name} has no district "${districtId}".`);
  if (district.id === draft.districtId) fail('already_here', `You are in ${district.name}.`);
  if (draft.day + 1 > draft.maxDays) {
    fail('not_enough_time', 'This is the last day. Finish the game to get your score.');
  }
  advanceDays(draft, 1);
  draft.districtId = district.id;
  draft.log.push(`Day ${draft.day} of ${draft.maxDays}. You are in ${district.name}, ${city.name}.`);
  arrive(draft, roller);
}

function travel(draft: GameState, roller: Roller, cityId: string): void {
  const destination = findCity(cityId);
  if (!destination) fail('unknown_place', `Unknown city "${cityId}".`);
  if (destination.id === draft.cityId) fail('already_here', `You are in ${destination.name}.`);
  const quote = travelQuote(draft.cityId, destination.id);
  if (quote.fare > draft.cash) {
    fail('not_enough_cash', `The trip costs $${quote.fare} and you have $${draft.cash}.`);
  }
  if (draft.day + quote.days > draft.maxDays) {
    fail('not_enough_time', `The trip takes ${quote.days} days. You do not have that much time.`);
  }
  draft.cash -= quote.fare;
  advanceDays(draft, quote.days);
  draft.cityId = destination.id;
  draft.districtId = destination.districts[0].id;
  // The police in the new city do not know the player yet.
  draft.cityArrivalDay = draft.day;
  draft.log.push(
    `Day ${draft.day} of ${draft.maxDays}. You paid $${quote.fare} and went ${quote.miles} miles ` +
      `to ${destination.districts[0].name}, ${destination.name}.`,
  );
  arrive(draft, roller);
}

function advanceDays(draft: GameState, days: number): void {
  for (let passed = 0; passed < days; passed += 1) {
    draft.day += 1;
    draft.debt = Math.round(draft.debt * (1 + CONFIG.debtInterestPerDay));
    draft.bank = Math.round(draft.bank * (1 + CONFIG.bankInterestPerDay));
    draft.health = Math.min(
      CONFIG.startingHealth,
      draft.health + CONFIG.healthRecoveredPerDay,
    );
  }
}

function arrive(draft: GameState, roller: Roller): void {
  generateMarket(draft, roller);

  if (roller.chance(policeChance(draft))) {
    const mostOfficers = Math.min(CONFIG.maximumOfficers, 1 + Math.floor(draft.day / 5));
    const officers = roller.whole(1, mostOfficers);
    draft.pending = { kind: 'police', officers, officersAtStart: officers };
    draft.log.push(
      officers === 1
        ? 'A police officer steps out in front of you. Run, fight, or surrender.'
        : `${officers} police officers close in on you. Run, fight, or surrender.`,
    );
    return;
  }

  randomEvent(draft, roller);
}

// --- Market ----------------------------------------------------------------

const VOLATILE_PRODUCTS: ReadonlySet<DrugId> = new Set<DrugId>(CONFIG.volatileProducts);

/**
 * How many times more likely a crash is on the given day than late in the game.
 * The result is the full multiplier on day 1. It decreases in a straight line
 * to 1 at the end of the early period.
 */
const earlyCrashMultiplier = (day: number, maxDays: number): number => {
  const gameFraction = (day - 1) / (maxDays - 1);
  const earlyPeriodLeft = Math.max(0, 1 - gameFraction / CONFIG.earlyCrashPeriodFraction);
  return 1 + (CONFIG.crashChanceMultiplierOnDayOne - 1) * earlyPeriodLeft;
};

/**
 * The chance of a price spike and of a price crash for one product, in a
 * market that opens on the given day.
 */
export const priceSwingChances = (
  drugId: DrugId,
  day: number,
  maxDays: number,
): PriceSwingChances => {
  const productMultiplier = VOLATILE_PRODUCTS.has(drugId) ? CONFIG.volatileChanceMultiplier : 1;
  return {
    spike: CONFIG.chancePriceSpike * productMultiplier,
    crash: CONFIG.chancePriceCrash * productMultiplier * earlyCrashMultiplier(day, maxDays),
  };
};

function generateMarket(draft: GameState, roller: Roller): void {
  const city = currentCity(draft);
  const available = DRUGS.filter(() => roller.chance(CONFIG.chanceProductIsAvailable));
  while (available.length < CONFIG.minimumProductsAvailable) {
    const missing = DRUGS.filter((drug) => !available.includes(drug));
    available.push(roller.pick(missing));
  }

  const market: GameState['market'] = {};
  for (const drug of DRUGS) {
    if (!available.includes(drug)) continue;
    let price =
      roller.whole(drug.minimumPrice, drug.maximumPrice) * (city.priceModifiers[drug.id] ?? 1);
    const chances = priceSwingChances(drug.id, draft.day, draft.maxDays);
    const swing = roller.next();
    if (swing < chances.spike) {
      price *= roller.whole(CONFIG.priceSwingMinimum, CONFIG.priceSwingMaximum);
      draft.log.push(`A big bust dried up the ${drug.name} supply. Prices are very high.`);
    } else if (swing < chances.spike + chances.crash) {
      price /= roller.whole(CONFIG.priceSwingMinimum, CONFIG.priceSwingMaximum);
      draft.log.push(`A large shipment of ${drug.name} just arrived. Prices are very low.`);
    }
    market[drug.id] = Math.max(1, Math.round(price));
  }
  draft.market = market;
}

// --- Random events ---------------------------------------------------------

function randomEvent(draft: GameState, roller: Roller): void {
  const roll = roller.next();
  let limit = CONFIG.chanceMugged;
  if (roll < limit) {
    if (draft.cash > 0) {
      const percent = roller.whole(CONFIG.muggedPercentMinimum, CONFIG.muggedPercentMaximum);
      const lost = Math.floor((draft.cash * percent) / 100);
      draft.cash -= lost;
      draft.log.push(`You were mugged on the way here. You lost $${lost}.`);
    }
    return;
  }

  limit += CONFIG.chanceFoundStash;
  if (roll < limit) {
    const space = freeSpace(draft);
    if (space > 0) {
      const drug = roller.pick(DRUGS.filter((item) => item.maximumPrice <= 5000));
      const quantity = Math.min(space, roller.whole(2, 8));
      draft.inventory[drug.id] = (draft.inventory[drug.id] ?? 0) + quantity;
      draft.log.push(`You found a bag that somebody dropped. It holds ${quantity} ${drug.name}.`);
    }
    return;
  }

  limit += CONFIG.chanceCoatOffer;
  if (roll < limit) {
    const price = roller.whole(CONFIG.coatPriceMinimum, CONFIG.coatPriceMaximum);
    draft.pending = { kind: 'coat', price, capacityGain: CONFIG.coatCapacityGain };
    draft.log.push(
      `A tailor offers you a coat with more pockets for $${price}. ` +
        `It holds ${CONFIG.coatCapacityGain} more units. Do you want it?`,
    );
    return;
  }

  limit += CONFIG.chanceGunOffer;
  if (roll < limit) {
    const price = roller.whole(CONFIG.gunPriceMinimum, CONFIG.gunPriceMaximum);
    draft.pending = { kind: 'gun', price };
    draft.log.push(`A man in an alley offers you a pistol for $${price}. Do you want it?`);
  }
}

function resolveOffer(draft: GameState, action: Action): void {
  const offer = draft.pending;
  if (!offer || offer.kind === 'police') fail('nothing_pending', 'There is no offer.');

  if (action.type === 'declineOffer') {
    draft.pending = null;
    draft.log.push('You said no.');
    return;
  }
  if (action.type !== 'acceptOffer') {
    fail('must_answer_offer', 'Accept or decline the offer first.');
  }
  if (offer.price > draft.cash) {
    fail('not_enough_cash', `The price is $${offer.price} and you have $${draft.cash}.`);
  }
  draft.cash -= offer.price;
  if (offer.kind === 'coat') {
    draft.capacity += offer.capacityGain;
    draft.log.push(`You bought the coat. You can carry ${draft.capacity} units.`);
  } else {
    draft.guns += 1;
    draft.log.push(`You bought the pistol. You have ${draft.guns}.`);
  }
  draft.pending = null;
}

// --- Police ----------------------------------------------------------------

function resolvePolice(draft: GameState, roller: Roller, action: Action): void {
  const encounter = draft.pending;
  if (!encounter || encounter.kind !== 'police') fail('nothing_pending', 'There are no police.');

  switch (action.type) {
    case 'run': {
      const escapeChance = Math.max(
        CONFIG.runChanceMinimum,
        CONFIG.runChanceBase - CONFIG.runChanceLostPerOfficer * encounter.officers,
      );
      if (roller.chance(escapeChance)) {
        draft.pending = null;
        draft.log.push('You got away.');
        return;
      }
      draft.log.push('You could not get away.');
      officersFire(draft, roller, encounter.officers);
      return;
    }

    case 'fight': {
      if (draft.guns < 1) fail('no_gun', 'You have no gun. Run or surrender.');
      const hitChance = Math.min(
        CONFIG.fightHitChanceMaximum,
        CONFIG.fightHitChanceBase + CONFIG.fightHitChancePerGun * draft.guns,
      );
      if (roller.chance(hitChance)) {
        encounter.officers -= 1;
        draft.log.push('You hit one officer.');
      } else {
        draft.log.push('You missed.');
      }
      if (encounter.officers === 0) {
        const loot =
          encounter.officersAtStart *
          roller.whole(CONFIG.lootPerOfficerMinimum, CONFIG.lootPerOfficerMaximum);
        draft.cash += loot;
        draft.pending = null;
        draft.log.push(`No officers are left. You found $${loot} and left quickly.`);
        return;
      }
      officersFire(draft, roller, encounter.officers);
      return;
    }

    case 'surrender': {
      const fine = Math.floor(draft.cash * CONFIG.surrenderFineFraction);
      const unitsLost = usedSpace(draft);
      draft.inventory = {};
      draft.cash -= fine;
      draft.pending = null;
      draft.log.push(
        `You surrendered. The officers took ${unitsLost} units of stock and a $${fine} fine.`,
      );
      return;
    }

    default:
      fail('must_answer_police', 'The police are here. Run, fight, or surrender.');
  }
}

function officersFire(draft: GameState, roller: Roller, officers: number): void {
  let damage = 0;
  for (let officer = 0; officer < officers; officer += 1) {
    if (roller.chance(CONFIG.officerHitChance)) {
      damage += roller.whole(CONFIG.officerDamageMinimum, CONFIG.officerDamageMaximum);
    }
  }
  if (damage === 0) {
    draft.log.push('The officers fired and missed.');
    return;
  }
  draft.health = Math.max(0, draft.health - damage);
  if (draft.health === 0) {
    draft.status = 'dead';
    draft.pending = null;
    draft.log.push('The officers fired and hit you. You did not survive. The game is over.');
    return;
  }
  draft.log.push(`The officers fired and hit you. Health: ${draft.health}.`);
}

/** All cities, for menus. */
export function listCities(): readonly CityDefinition[] {
  return CITIES;
}
