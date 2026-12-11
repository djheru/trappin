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

  // Price spikes and crashes. Each chance is for one product in one market.
  // A spike multiplies the price by the swing. A crash divides the price by it.
  chancePriceSpike: 0.06,
  chancePriceCrash: 0.06,
  priceSwingMinimum: 3,
  priceSwingMaximum: 6,
  // These products get spikes and crashes more often than the others.
  // Both chances are multiplied by this value.
  volatileProducts: ['cocaine', 'acid', 'weed'],
  volatileChanceMultiplier: 2,
  // A crash is more likely at the start of a game. On day 1, the crash chance
  // is multiplied by this value. The multiplier decreases in a straight line
  // to 1 at the end of the early period. The early period is a fraction of
  // the game length: 0.5 is the first half. It must be greater than 0.
  crashChanceMultiplierOnDayOne: 2,
  earlyCrashPeriodFraction: 0.5,

  // Travel between cities.
  fareBase: 40,
  farePerMile: 0.12,
  milesPerTravelDay: 1000,

  // Police. The chance that police stop the player on arrival in a district
  // grows with the number of days in the same city. Travel to a different
  // city starts the count again.
  // The chance on the day of arrival in a city:
  policeChanceOnArrivalInCity: 0.05,
  // The chance after the full number of days in the city. 1 is every move.
  policeChanceAtFullHeat: 1,
  policeDaysToFullHeat: 14,
  // The shape of the increase. 1 is a straight line. A larger value keeps the
  // chance low for more days and then increases it more quickly.
  policeHeatCurve: 3,
  // Added in proportion to how full the coat is.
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
