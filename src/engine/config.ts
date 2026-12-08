// All tuning values for the game are in this file.
// Change a value here and run the tests to see the effect.

export const CONFIG = {
  defaultDays: 30,
  minimumDays: 5,
  maximumDays: 365,
  defaultStartCityId: 'new-york',

  startingCash: 2000,
  startingDebt: 5500,
  startingCapacity: 100,
  startingHealth: 100,

  // Applied one time for each day that passes.
  debtInterestPerDay: 0.1,
  bankInterestPerDay: 0.05,
  healthRecoveredPerDay: 10,
  maximumDebt: 30000,

  // Market.
  chanceProductIsAvailable: 0.8,
  minimumProductsAvailable: 4,
  chancePriceSpike: 0.04,
  chancePriceCrash: 0.04,
  priceSwingMinimum: 3,
  priceSwingMaximum: 6,

  // Travel between cities.
  fareBase: 40,
  farePerMile: 0.12,
  milesPerTravelDay: 1000,

  // Police.
  policeChanceLocalMove: 0.07,
  policeChanceCityTravel: 0.12,
  policeChanceAddedWhenFullyLoaded: 0.1,
  maximumOfficers: 6,
  runChanceBase: 0.65,
  runChanceLostPerOfficer: 0.07,
  runChanceMinimum: 0.25,
  fightHitChanceBase: 0.3,
  fightHitChancePerGun: 0.12,
  fightHitChanceMaximum: 0.85,
  officerHitChance: 0.25,
  officerDamageMinimum: 4,
  officerDamageMaximum: 12,
  surrenderFineFraction: 0.2,
  lootPerOfficerMinimum: 200,
  lootPerOfficerMaximum: 600,

  // Other random events. Only one can occur on arrival.
  chanceMugged: 0.05,
  chanceFoundStash: 0.05,
  chanceCoatOffer: 0.08,
  chanceGunOffer: 0.06,
  muggedPercentMinimum: 10,
  muggedPercentMaximum: 30,
  coatCapacityGain: 20,
  coatPriceMinimum: 200,
  coatPriceMaximum: 400,
  gunPriceMinimum: 300,
  gunPriceMaximum: 600,
} as const;
