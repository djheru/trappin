// Terminal version of the game. Run it with: npm run play
// Optional: npm run play -- --seed 123 --days 60 --city phoenix --name Philip
//
// Finished games are saved in scores.json in the current folder. This is a
// local stand-in for the online score page.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import {
  CITIES,
  DRUGS,
  GameError,
  applyAction,
  bankLocation,
  createGame,
  currentCity,
  currentDistrict,
  freeSpace,
  isAtBank,
  isDrugId,
  policeChanceOfNextMove,
  rankScores,
  score,
  toScoreEntry,
  travelQuote,
  type Action,
  type GameState,
  type ScoreEntry,
} from '../src/engine';

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const money = (amount: number) =>
  `${amount < 0 ? '-' : ''}$${Math.abs(amount).toLocaleString('en-US')}`;

function show(game: GameState): void {
  const city = currentCity(game);
  const district = currentDistrict(game);
  console.log('');
  for (const line of game.log) console.log(`  ${line}`);
  console.log('');
  console.log(
    `Day ${game.day}/${game.maxDays} | ${district.name}, ${city.name}` +
      `${isAtBank(game) ? ' (lender and your bank)' : district.services ? ' (lender)' : ''}`,
  );
  console.log(
    `Cash ${money(game.cash)} | Debt ${money(game.debt)} | Bank ${money(game.bank)} | ` +
      `Space ${freeSpace(game)}/${game.capacity} | Guns ${game.guns} | Health ${game.health} | ` +
      `Heat ${Math.round(policeChanceOfNextMove(game) * 100)}%`,
  );
  if (game.status !== 'active') return;

  console.log('');
  console.log('  Product     Price      You have');
  for (const drug of DRUGS) {
    const price = game.market[drug.id];
    const held = game.inventory[drug.id] ?? 0;
    if (price === undefined && held === 0) continue;
    console.log(
      `  ${drug.id.padEnd(10)}  ${(price === undefined ? 'no trade' : money(price)).padEnd(9)}  ${held || ''}`,
    );
  }
  console.log('');
  if (game.pending?.kind === 'police') {
    console.log(`Police: ${game.pending.officers}. Commands: run, fight, surrender`);
  } else if (game.pending) {
    console.log(`Offer: ${money(game.pending.price)}. Commands: yes, no`);
  } else {
    const districts = city.districts
      .filter((item) => item.id !== district.id)
      .map((item) => item.id)
      .join(', ');
    console.log(`Districts (1 day): ${districts}`);
    if (!isAtBank(game)) console.log(`Your bank: ${bankLocation(game)}`);
    console.log('Type "help" for commands, "cities" for travel prices, or "scores" for the top 10.');
  }
}

function showCities(game: GameState): void {
  console.log('');
  for (const city of CITIES) {
    if (city.id === game.cityId) continue;
    const quote = travelQuote(game.cityId, city.id);
    console.log(
      `  ${city.id.padEnd(12)} ${money(quote.fare).padEnd(6)} ${quote.days} day${quote.days === 1 ? '' : 's'}`,
    );
  }
}

const SCORES_FILE = 'scores.json';

function readScores(): ScoreEntry[] {
  if (!existsSync(SCORES_FILE)) return [];
  try {
    return JSON.parse(readFileSync(SCORES_FILE, 'utf8')) as ScoreEntry[];
  } catch {
    console.log(`  Could not read ${SCORES_FILE}. Delete the file to start a new score list.`);
    return [];
  }
}

function showScores(entries: ScoreEntry[], playerName: string, maxDays: number): void {
  const table = (title: string, rows: ScoreEntry[]) => {
    console.log(`\n${title}`);
    if (rows.length === 0) console.log('  No finished games yet.');
    rows.forEach((row, index) => {
      console.log(
        `  ${String(index + 1).padStart(2)}. ${money(row.score).padStart(14)}  ` +
          `${row.playerName.padEnd(12)} ${row.finishedAt.slice(0, 10)}`,
      );
    });
  };
  table(`Your top 10 (${maxDays}-day games)`, rankScores(entries, { playerId: playerName, maxDays }));
  table(`Top 10 for all players (${maxDays}-day games)`, rankScores(entries, { maxDays }));
}

const HELP = `
  buy <product> <quantity|max>     sell <product> <quantity|all>
  dump <product> <quantity|all>    go <district>
  travel <city>                    cities
  repay <amount|all>               borrow <amount>
  deposit <amount|all>             withdraw <amount|all>
  finish                           scores
  quit
`;

function amountFrom(text: string | undefined, everything: number): number {
  if (text === 'all' || text === 'max') return everything;
  return Number(text);
}

function parse(
  game: GameState,
  input: string,
): Action | 'help' | 'cities' | 'scores' | 'quit' | null {
  const [command, first, second] = input.trim().toLowerCase().split(/\s+/);
  switch (command) {
    case 'help':
    case 'cities':
    case 'scores':
    case 'quit':
      return command;
    case 'buy':
    case 'sell':
    case 'dump': {
      if (!first || !isDrugId(first)) return null;
      const price = game.market[first];
      const everything =
        command === 'buy'
          ? Math.min(freeSpace(game), price ? Math.floor(game.cash / price) : 0)
          : (game.inventory[first] ?? 0);
      return { type: command, drug: first, quantity: amountFrom(second, everything) };
    }
    case 'go':
      return first ? { type: 'move', districtId: first } : null;
    case 'travel':
      return first ? { type: 'travel', cityId: first } : null;
    case 'repay':
      return { type: 'repay', amount: amountFrom(first, Math.min(game.cash, game.debt)) };
    case 'borrow':
      return { type: 'borrow', amount: Number(first) };
    case 'deposit':
      return { type: 'deposit', amount: amountFrom(first, game.cash) };
    case 'withdraw':
      return { type: 'withdraw', amount: amountFrom(first, game.bank) };
    case 'yes':
      return { type: 'acceptOffer' };
    case 'no':
      return { type: 'declineOffer' };
    case 'run':
    case 'fight':
    case 'surrender':
    case 'finish':
      return { type: command };
    default:
      return null;
  }
}

async function main(): Promise<void> {
  const seed = Number(option('seed') ?? Math.floor(Math.random() * 2 ** 31));
  let game = createGame({
    seed,
    maxDays: option('days') ? Number(option('days')) : undefined,
    startCityId: option('city'),
  });
  const playerName = option('name') ?? 'Player';
  console.log(`Trappin' (seed ${seed})`);
  show(game);

  const terminal = createInterface({ input: stdin, output: stdout, prompt: '> ' });
  terminal.prompt();
  for await (const line of terminal) {
    const parsed = parse(game, line);
    if (parsed === 'quit') break;
    if (parsed === 'help') console.log(HELP);
    else if (parsed === 'cities') showCities(game);
    else if (parsed === 'scores') showScores(readScores(), playerName, game.maxDays);
    else if (parsed === null) console.log('  That is not a command. Type "help".');
    else {
      try {
        game = applyAction(game, parsed);
        show(game);
      } catch (error) {
        if (!(error instanceof GameError)) throw error;
        console.log(`  ${error.message}`);
      }
    }
    if (game.status !== 'active') break;
    terminal.prompt();
  }
  terminal.close();
  if (game.status !== 'active') {
    console.log(`\nFinal score: ${money(score(game))}${game.status === 'dead' ? ' (you died)' : ''}`);
    const entry = toScoreEntry(game, { playerId: playerName, playerName }, new Date());
    if (entry) writeFileSync(SCORES_FILE, JSON.stringify([...readScores(), entry], null, 2));
    else console.log('A game that ends in death does not go on the score page.');
    showScores(readScores(), playerName, game.maxDays);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
