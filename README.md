# Trappin'

A turn-based trading game in the style of a 1984 text-mode program. You start
with a small amount of cash and a debt. You buy low, sell high, and move
between districts and cities. Your score is cash plus bank balance minus debt
when the game ends.

## Run it on your computer

```
npm install
npm run dev       # the game in a browser, guest play
npm test          # engine, guest client, and server tests
npm run play      # terminal version
```

Guest play needs no AWS account. The engine runs in the browser and scores
stay on that device.

## Turn on sign-in and the shared score page

You need AWS credentials on your computer.

```
npm run sandbox   # deploys a personal copy of the backend and writes amplify_outputs.json
npm run dev       # in a second terminal
```

When `amplify_outputs.json` is there, the title screen offers "Sign in".
To publish the game for friends, connect the repository to Amplify Hosting.
Amplify builds the backend and the frontend from the same repository.

Sign-up is open to any person who has the address of the site. To limit the
game to friends, turn off self sign-up in the Cognito user pool and create
the accounts yourself.

## Rules

- A game is 30, 60, or 90 days.
- There are 9 cities. Each city has 4 or 5 districts.
- A move to a different district in the same city uses 1 day.
- Travel to a different city costs a fare and uses 1 to 3 days. Both depend on distance.
- Each city has its own price levels. For example, cocaine is cheaper in Miami
  and weed is cheaper in Denver.
- Each day, debt grows 10 percent and the bank balance grows 5 percent.
- The lender is in the first district of each city.
- The bank is only in your home district, where the game starts. Money in the
  bank earns interest and is safe from muggings and police fines. You must go
  home to deposit or withdraw.
- Your coat holds 100 units. A tailor sometimes offers a larger coat.
- On arrival, one of these can occur: a price spike or crash, a mugging,
  found stock, a coat offer, a gun offer, or a police encounter.
- A spike multiplies a price by 3 to 6. A crash divides it by 3 to 6.
  Cocaine, acid, and weed get spikes and crashes two times as often as the
  other products.
- A crash is two times as likely on day 1. The added chance decreases each
  day and is gone at the middle of the game.
- The police learn your face. On the day you arrive in a city, the chance of
  police on a move is 5 percent. It grows slowly in the first week and then
  quickly. After 14 days in the same city, police stop you on every move.
  Travel to a different city starts the count again. A full coat adds
  10 percent. "Heat" on the game screen shows the chance for your next move.
- With police, you can run, fight (you need a gun), or surrender (you lose
  all stock and 20 percent of your cash).
- If your health goes to zero, the game is over.
- A finished game goes on the score page. A game that ends in death does not.
  Each game length has its own score lists.

## Keys

| Key | Command | Key | Command |
|---|---|---|---|
| B | Buy | L | Lender |
| S | Sell | K | Bank |
| D | Dump | H | Scores |
| G | Go to a district | F | Finish the game |
| T | Travel to a city | R | Restart the game |
| Esc | Close a window | | |

Number keys pick a row in a list. Every command also works with a tap or a click.

Restart stops the game in progress, without a score, and starts a new game
on day 1 with the same length and the same home city. The prices are new.
After a game is over, Restart does the same without a question.

## Design

### Engine (`src/engine`)

- `createGame({ seed, maxDays, startCityId })` returns a new game state.
- `applyAction(state, action)` returns the next game state. It never changes
  the state that you give it. It throws a `GameError` with a `code` if the
  action is not permitted.
- All random events come from a seeded sequence. The same seed and the same
  actions always give the same game.
- `toPublicView(state)` removes the seed and the random state. A player who
  has the random state can predict future prices.
- `config.ts` has every tuning value. `data.ts` has the products, cities,
  districts, and city price levels.

### Backend (`amplify`)

- `auth/resource.ts`: Cognito sign-in with email. The preferred username is
  the name on the score page.
- `data/resource.ts`: two tables and three operations.
  - `Game`: one record for each player, with the full engine state. Browsers
    cannot read or write this table.
  - `Score`: one record for each finished game. Signed-in players can read
    it. Only the function can write it. Two indexes give "your top 10" and
    "top 10 for all players" for each game length.
  - `startGame`, `takeAction`, `currentGame`: the only way a browser can
    change or read a game.
- `functions/game/handler.ts`: one Lambda function for the three operations.
  It runs the engine, saves the state, writes the score when a game
  finishes, and returns the public view.

A player cannot change prices, cash, or scores from the browser, because the
browser never holds the seed and never writes to the tables.

### Frontend (`src`)

- `client/local.ts` is guest play. `client/remote.ts` is online play. The
  screens use the same interface for both.
- `ui/` has the screens. `styles.css` has the look: the 16-color IBM PC
  palette, one fixed-width typeface, single-line boxes, a blue key bar, and
  inverse video for the selected row.
- `Online.tsx` loads only when a player chooses to sign in.

## Not done yet

- The backend passes type checks and CloudFormation synthesis. It was not
  deployed or run against AWS. Run `npm run sandbox` and play one signed-in
  game to confirm it.
