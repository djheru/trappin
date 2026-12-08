import type { CityDefinition, DrugDefinition, DrugId } from './types';

// Products, most expensive first.
export const DRUGS: readonly DrugDefinition[] = [
  { id: 'cocaine', name: 'Cocaine', minimumPrice: 15000, maximumPrice: 29000 },
  { id: 'heroin', name: 'Heroin', minimumPrice: 5000, maximumPrice: 14000 },
  { id: 'molly', name: 'Molly', minimumPrice: 1500, maximumPrice: 4400 },
  { id: 'acid', name: 'Acid', minimumPrice: 1000, maximumPrice: 4500 },
  { id: 'pcp', name: 'PCP', minimumPrice: 1000, maximumPrice: 2500 },
  { id: 'shrooms', name: 'Shrooms', minimumPrice: 600, maximumPrice: 1350 },
  { id: 'hash', name: 'Hash', minimumPrice: 450, maximumPrice: 1500 },
  { id: 'weed', name: 'Weed', minimumPrice: 300, maximumPrice: 900 },
  { id: 'speed', name: 'Speed', minimumPrice: 90, maximumPrice: 250 },
  { id: 'ludes', name: 'Ludes', minimumPrice: 10, maximumPrice: 60 },
];

// Cities. The first district of each city has the lender.
// The bank is only in the district where the game starts.
// The price modifiers give each city a different market, which is the
// reason to pay for travel.
export const CITIES: readonly CityDefinition[] = [
  {
    id: 'new-york',
    name: 'New York',
    latitude: 40.71,
    longitude: -74.01,
    districts: [
      { id: 'bronx', name: 'The Bronx', services: true },
      { id: 'brooklyn', name: 'Brooklyn', services: false },
      { id: 'manhattan', name: 'Manhattan', services: false },
      { id: 'queens', name: 'Queens', services: false },
      { id: 'staten-island', name: 'Staten Island', services: false },
    ],
    priceModifiers: { cocaine: 1.15, heroin: 1.1, molly: 1.1, weed: 1.25 },
  },
  {
    id: 'miami',
    name: 'Miami',
    latitude: 25.76,
    longitude: -80.19,
    districts: [
      { id: 'downtown', name: 'Downtown', services: true },
      { id: 'south-beach', name: 'South Beach', services: false },
      { id: 'wynwood', name: 'Wynwood', services: false },
      { id: 'coconut-grove', name: 'Coconut Grove', services: false },
    ],
    priceModifiers: { cocaine: 0.75, heroin: 0.9, speed: 1.2 },
  },
  {
    id: 'atlanta',
    name: 'Atlanta',
    latitude: 33.75,
    longitude: -84.39,
    districts: [
      { id: 'midtown', name: 'Midtown', services: true },
      { id: 'buckhead', name: 'Buckhead', services: false },
      { id: 'old-fourth-ward', name: 'Old Fourth Ward', services: false },
      { id: 'little-five-points', name: 'Little Five Points', services: false },
    ],
    priceModifiers: { molly: 0.85, ludes: 0.8, pcp: 0.85, acid: 1.15 },
  },
  {
    id: 'chicago',
    name: 'Chicago',
    latitude: 41.88,
    longitude: -87.63,
    districts: [
      { id: 'the-loop', name: 'The Loop', services: true },
      { id: 'wicker-park', name: 'Wicker Park', services: false },
      { id: 'river-north', name: 'River North', services: false },
      { id: 'lincoln-park', name: 'Lincoln Park', services: false },
    ],
    priceModifiers: { heroin: 0.9, cocaine: 1.1, weed: 1.15, hash: 1.1 },
  },
  {
    id: 'houston',
    name: 'Houston',
    latitude: 29.76,
    longitude: -95.37,
    districts: [
      { id: 'downtown', name: 'Downtown', services: true },
      { id: 'montrose', name: 'Montrose', services: false },
      { id: 'the-heights', name: 'The Heights', services: false },
      { id: 'midtown', name: 'Midtown', services: false },
    ],
    priceModifiers: { cocaine: 0.85, heroin: 0.85, weed: 0.85, shrooms: 1.2 },
  },
  {
    id: 'denver',
    name: 'Denver',
    latitude: 39.74,
    longitude: -104.99,
    districts: [
      { id: 'lodo', name: 'LoDo', services: true },
      { id: 'five-points', name: 'Five Points', services: false },
      { id: 'cherry-creek', name: 'Cherry Creek', services: false },
      { id: 'baker', name: 'Baker', services: false },
    ],
    priceModifiers: { weed: 0.7, shrooms: 0.75, acid: 0.85, cocaine: 1.15 },
  },
  {
    id: 'phoenix',
    name: 'Phoenix',
    latitude: 33.45,
    longitude: -112.07,
    districts: [
      { id: 'downtown', name: 'Downtown', services: true },
      { id: 'tempe', name: 'Tempe', services: false },
      { id: 'scottsdale', name: 'Scottsdale', services: false },
      { id: 'mesa', name: 'Mesa', services: false },
    ],
    priceModifiers: { speed: 0.75, weed: 0.85, heroin: 0.9, molly: 1.15 },
  },
  {
    id: 'los-angeles',
    name: 'Los Angeles',
    latitude: 34.05,
    longitude: -118.24,
    districts: [
      { id: 'downtown', name: 'Downtown', services: true },
      { id: 'hollywood', name: 'Hollywood', services: false },
      { id: 'venice', name: 'Venice', services: false },
      { id: 'echo-park', name: 'Echo Park', services: false },
    ],
    priceModifiers: { weed: 0.8, speed: 0.8, molly: 0.9, ludes: 1.25 },
  },
  {
    id: 'seattle',
    name: 'Seattle',
    latitude: 47.61,
    longitude: -122.33,
    districts: [
      { id: 'pioneer-square', name: 'Pioneer Square', services: true },
      { id: 'capitol-hill', name: 'Capitol Hill', services: false },
      { id: 'ballard', name: 'Ballard', services: false },
      { id: 'fremont', name: 'Fremont', services: false },
    ],
    priceModifiers: { shrooms: 0.75, weed: 0.8, heroin: 0.9, cocaine: 1.2 },
  },
];

export function findDrug(id: string): DrugDefinition | undefined {
  return DRUGS.find((drug) => drug.id === id);
}

export function findCity(id: string): CityDefinition | undefined {
  return CITIES.find((city) => city.id === id);
}

export function isDrugId(id: string): id is DrugId {
  return findDrug(id) !== undefined;
}

/** Straight-line distance between two cities, in miles. */
export function milesBetween(from: CityDefinition, to: CityDefinition): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusMiles = 3958.8;
  const latitudeChange = toRadians(to.latitude - from.latitude);
  const longitudeChange = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeChange / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(longitudeChange / 2) ** 2;
  return Math.round(2 * earthRadiusMiles * Math.asin(Math.sqrt(a)));
}
