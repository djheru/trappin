export type DrugId =
  | 'cocaine'
  | 'heroin'
  | 'acid'
  | 'molly'
  | 'pcp'
  | 'shrooms'
  | 'hash'
  | 'weed'
  | 'speed'
  | 'ludes';

export interface DrugDefinition {
  id: DrugId;
  name: string;
  /** Lowest and highest usual price for one unit, in dollars. */
  minimumPrice: number;
  maximumPrice: number;
}

export interface District {
  id: string;
  name: string;
  /** True if the lender operates in this district. */
  services: boolean;
}

export interface CityDefinition {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  /** The first district is where the player arrives. */
  districts: District[];
  /** Price multipliers for this city. A missing product uses 1. */
  priceModifiers: Partial<Record<DrugId, number>>;
}

export interface PoliceEncounter {
  kind: 'police';
  officers: number;
  officersAtStart: number;
}

export interface CoatOffer {
  kind: 'coat';
  price: number;
  capacityGain: number;
}

export interface GunOffer {
  kind: 'gun';
  price: number;
}

export type Pending = PoliceEncounter | CoatOffer | GunOffer;

export type GameStatus = 'active' | 'finished' | 'dead';

export interface GameState {
  version: 1;
  /** The seed the game started with. Keep this on the server. */
  seed: number;
  /** Current state of the random number sequence. Keep this on the server. */
  randomState: number;

  day: number;
  maxDays: number;
  cityId: string;
  districtId: string;
  /** Where the game started. The bank is only in the home district. */
  homeCityId: string;
  homeDistrictId: string;
  /**
   * The day on which the player arrived in the current city. The chance of
   * police grows with the number of days in the city. A game that was saved
   * before this value existed does not have it. The next action then sets
   * it to the current day.
   */
  cityArrivalDay?: number;

  cash: number;
  debt: number;
  bank: number;

  capacity: number;
  inventory: Partial<Record<DrugId, number>>;
  guns: number;
  health: number;

  /** Today's prices here. A product that is not listed is not traded today. */
  market: Partial<Record<DrugId, number>>;

  /** An encounter or offer that the player must answer before anything else. */
  pending: Pending | null;

  /** Messages produced by the most recent action. */
  log: string[];

  status: GameStatus;
}

/** The game state without the values that let a player predict the future. */
export type PublicGameState = Omit<GameState, 'seed' | 'randomState'>;

export interface NewGameOptions {
  seed: number;
  maxDays?: number;
  startCityId?: string;
}

export type Action =
  | { type: 'buy'; drug: DrugId; quantity: number }
  | { type: 'sell'; drug: DrugId; quantity: number }
  | { type: 'dump'; drug: DrugId; quantity: number }
  | { type: 'move'; districtId: string }
  | { type: 'travel'; cityId: string }
  | { type: 'repay'; amount: number }
  | { type: 'borrow'; amount: number }
  | { type: 'deposit'; amount: number }
  | { type: 'withdraw'; amount: number }
  | { type: 'acceptOffer' }
  | { type: 'declineOffer' }
  | { type: 'run' }
  | { type: 'fight' }
  | { type: 'surrender' }
  | { type: 'finish' };

export type GameErrorCode =
  | 'game_over'
  | 'must_answer_police'
  | 'must_answer_offer'
  | 'nothing_pending'
  | 'invalid_amount'
  | 'unknown_drug'
  | 'unknown_place'
  | 'not_traded_here'
  | 'not_enough_cash'
  | 'not_enough_space'
  | 'not_enough_stock'
  | 'no_services_here'
  | 'no_bank_here'
  | 'not_enough_time'
  | 'already_here'
  | 'no_gun'
  | 'limit_reached'
  | 'invalid_option';

/** Chances for one product in one market. Each is from 0 to 1. */
export interface PriceSwingChances {
  /** The price goes far above the usual range. */
  spike: number;
  /** The price goes far below the usual range. */
  crash: number;
}

export interface TravelQuote {
  miles: number;
  days: number;
  fare: number;
}
