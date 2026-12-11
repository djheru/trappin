import { useState, type FormEvent } from 'react';
import {
  CITIES,
  CONFIG,
  DRUGS,
  bankLocation,
  currentCity,
  findDrug,
  freeSpace,
  travelQuote,
  type Action,
  type DrugId,
  type PublicGameState,
} from '../engine';
import { Command, Menu, Window, money, useHotkeys, type MenuItem } from './parts';

/** Sends an action. Returns null on success or the reason for the refusal. */
export type Act = (action: Action) => Promise<string | null>;

interface DialogProps {
  game: PublicGameState;
  act: Act;
  onClose: () => void;
}

export type TradeMode = 'buy' | 'sell' | 'dump';

const TRADE_WORD: Record<TradeMode, string> = { buy: 'Buy', sell: 'Sell', dump: 'Dump' };

// --- Amount entry ------------------------------------------------------------

interface AmountFormProps {
  label: string;
  maximum: number;
  onSubmit: (amount: number) => Promise<string | null>;
}

function AmountForm({ label, maximum, onSubmit }: AmountFormProps) {
  const [text, setText] = useState(String(Math.max(0, maximum)));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(text.replace(/[,$\s]/g, ''));
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setProblem('Type a whole number greater than zero.');
      return;
    }
    setBusy(true);
    setProblem(await onSubmit(amount));
    setBusy(false);
  };

  return (
    <form onSubmit={submit}>
      <label className="block">
        <span className="block">{label}</span>
        <input
          className="field mt-1"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={(event) => event.target.select()}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
        />
      </label>
      <p className="m-0 mt-1 text-text">Most you can enter: {maximum.toLocaleString('en-US')}</p>
      {problem && (
        <p className="m-0 mt-1 text-cash" role="alert">
          {problem}
        </p>
      )}
      <div className="mt-2">
        <button type="submit" className="command" disabled={busy}>
          <span className="command-key">Enter</span>
          {busy ? 'Working' : 'Confirm'}
        </button>
      </div>
    </form>
  );
}

// --- Buy, sell, dump ---------------------------------------------------------

function mostOf(game: PublicGameState, mode: TradeMode, drug: DrugId): number {
  if (mode !== 'buy') return game.inventory[drug] ?? 0;
  const price = game.market[drug];
  return price ? Math.min(freeSpace(game), Math.floor(game.cash / price)) : 0;
}

export function TradeWindow({
  game,
  act,
  onClose,
  mode,
  drug: firstDrug,
}: DialogProps & { mode: TradeMode; drug?: DrugId }) {
  const [drug, setDrug] = useState<DrugId | undefined>(firstDrug);
  const word = TRADE_WORD[mode];

  if (!drug) {
    const items: MenuItem[] = DRUGS.filter((item) => {
      const held = (game.inventory[item.id] ?? 0) > 0;
      const traded = game.market[item.id] !== undefined;
      return mode === 'buy' ? traded : mode === 'sell' ? held && traded : held;
    }).map((item) => {
      const price = game.market[item.id];
      const held = game.inventory[item.id] ?? 0;
      return {
        label: item.name,
        detail:
          mode === 'dump'
            ? `have ${held}`
            : `${money(price ?? 0)}${mode === 'sell' ? `  have ${held}` : ''}`,
        disabled: mostOf(game, mode, item.id) < 1,
        onPick: () => setDrug(item.id),
      };
    });
    const empty =
      mode === 'buy'
        ? 'Nothing is for sale here today.'
        : mode === 'sell'
          ? 'Nobody here buys what you carry. Go to a different district.'
          : 'You carry nothing.';
    return (
      <Window title={`${word} which product?`} onClose={onClose}>
        <Menu items={items} empty={empty} />
      </Window>
    );
  }

  const name = findDrug(drug)?.name ?? drug;
  const price = game.market[drug];
  const title = mode === 'dump' || price === undefined ? `${word} ${name}` : `${word} ${name} at ${money(price)}`;
  return (
    <Window title={title} onClose={onClose}>
      <AmountForm
        label="How many units?"
        maximum={mostOf(game, mode, drug)}
        onSubmit={async (quantity) => {
          const problem = await act({ type: mode, drug, quantity });
          if (!problem) onClose();
          return problem;
        }}
      />
    </Window>
  );
}

/** Opens when the player picks a row of the market table. */
export function ProductWindow({
  game,
  onClose,
  drug,
  onMode,
}: Omit<DialogProps, 'act'> & { drug: DrugId; onMode: (mode: TradeMode) => void }) {
  const held = game.inventory[drug] ?? 0;
  const price = game.market[drug];
  return (
    <Window title={findDrug(drug)?.name ?? drug} onClose={onClose}>
      <Menu
        items={[
          { label: 'Buy', detail: price ? money(price) : 'no trade', disabled: mostOf(game, 'buy', drug) < 1, onPick: () => onMode('buy') },
          { label: 'Sell', detail: `have ${held}`, disabled: !price || held < 1, onPick: () => onMode('sell') },
          { label: 'Dump', detail: 'for nothing', disabled: held < 1, onPick: () => onMode('dump') },
        ]}
      />
    </Window>
  );
}

// --- Movement ----------------------------------------------------------------

export function GoWindow({ game, act, onClose }: DialogProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const city = currentCity(game);
  const lastDay = game.day >= game.maxDays;
  const items: MenuItem[] = city.districts
    .filter((district) => district.id !== game.districtId)
    .map((district) => {
      const isBank = city.id === game.homeCityId && district.id === game.homeDistrictId;
      return {
        label: district.name,
        detail: isBank ? 'lender, your bank' : district.services ? 'lender' : undefined,
        disabled: lastDay,
        onPick: async () => {
          const refused = await act({ type: 'move', districtId: district.id });
          if (refused) setProblem(refused);
          else onClose();
        },
      };
    });
  return (
    <Window title={`Go where in ${city.name}? (1 day)`} onClose={onClose}>
      <Menu items={items} />
      {lastDay && <p className="m-0 mt-2 text-cash">This is the last day. Finish the game to get your score.</p>}
      {problem && <p className="m-0 mt-2 text-cash" role="alert">{problem}</p>}
    </Window>
  );
}

export function TravelWindow({ game, act, onClose }: DialogProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const items: MenuItem[] = CITIES.filter((city) => city.id !== game.cityId).map((city) => {
    const quote = travelQuote(game.cityId, city.id);
    const home = city.id === game.homeCityId;
    return {
      label: `${city.name}${home ? ' (home)' : ''}`,
      detail: `${money(quote.fare)}  ${quote.days} day${quote.days === 1 ? '' : 's'}`,
      disabled: quote.fare > game.cash || game.day + quote.days > game.maxDays,
      onPick: async () => {
        const refused = await act({ type: 'travel', cityId: city.id });
        if (refused) setProblem(refused);
        else onClose();
      },
    };
  });
  return (
    <Window title="Travel to which city?" onClose={onClose}>
      <Menu items={items} />
      <p className="m-0 mt-2 text-text">
        A city is dimmed if you do not have the fare or the days.
      </p>
      {problem && <p className="m-0 mt-2 text-cash" role="alert">{problem}</p>}
    </Window>
  );
}

// --- Lender and bank ---------------------------------------------------------

type MoneyMove = 'repay' | 'borrow' | 'deposit' | 'withdraw';

function MoneyWindow({
  act,
  onClose,
  title,
  summary,
  choices,
}: Pick<DialogProps, 'act' | 'onClose'> & {
  title: string;
  summary: string;
  choices: { move: MoneyMove; label: string; maximum: number }[];
}) {
  const [picked, setPicked] = useState<(typeof choices)[number] | null>(null);
  if (!picked) {
    return (
      <Window title={title} onClose={onClose}>
        <p className="m-0 mb-2">{summary}</p>
        <Menu
          items={choices.map((choice) => ({
            label: choice.label,
            detail: `up to ${money(choice.maximum)}`,
            disabled: choice.maximum < 1,
            onPick: () => setPicked(choice),
          }))}
        />
      </Window>
    );
  }
  return (
    <Window title={`${title}: ${picked.label.toLowerCase()}`} onClose={onClose}>
      <AmountForm
        label="How many dollars?"
        maximum={picked.maximum}
        onSubmit={async (amount) => {
          const problem = await act({ type: picked.move, amount });
          if (!problem) onClose();
          return problem;
        }}
      />
    </Window>
  );
}

export function LenderWindow({ game, act, onClose }: DialogProps) {
  const percent = Math.round(CONFIG.debtInterestPerDay * 100);
  return (
    <MoneyWindow
      act={act}
      onClose={onClose}
      title="Lender"
      summary={`You owe ${money(game.debt)}. The debt grows ${percent} percent each day.`}
      choices={[
        { move: 'repay', label: 'Repay', maximum: Math.min(game.cash, game.debt) },
        { move: 'borrow', label: 'Borrow', maximum: Math.max(0, CONFIG.maximumDebt - game.debt) },
      ]}
    />
  );
}

export function BankWindow({ game, act, onClose }: DialogProps) {
  const percent = Math.round(CONFIG.bankInterestPerDay * 100);
  return (
    <MoneyWindow
      act={act}
      onClose={onClose}
      title="Bank"
      summary={`Balance ${money(game.bank)}. It earns ${percent} percent each day and nobody can take it.`}
      choices={[
        { move: 'deposit', label: 'Deposit', maximum: game.cash },
        { move: 'withdraw', label: 'Withdraw', maximum: game.bank },
      ]}
    />
  );
}

export function BankAwayWindow({ game, onClose }: Omit<DialogProps, 'act'>) {
  return (
    <Window title="Bank" onClose={onClose}>
      <p className="m-0">
        Your bank is in {bankLocation(game)}. Go there to deposit or withdraw. Balance:{' '}
        <span className="text-cash">{money(game.bank)}</span>.
      </p>
    </Window>
  );
}

// --- Things the player must answer ---------------------------------------------

function AnswerLog({ lines }: { lines: string[] }) {
  return (
    <div className="mb-2" aria-live="polite">
      {lines.map((line, index) => (
        <p key={index} className="m-0">
          {line}
        </p>
      ))}
    </div>
  );
}

export function PoliceWindow({ game, act, busy }: Omit<DialogProps, 'onClose'> & { busy: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const answer = async (type: 'run' | 'fight' | 'surrender') => setProblem(await act({ type }));
  const armed = game.guns > 0;
  useHotkeys(
    { r: () => void answer('run'), f: armed && (() => void answer('fight')), s: () => void answer('surrender') },
    !busy,
  );
  if (game.pending?.kind !== 'police') return null;
  const { officers } = game.pending;
  return (
    <Window title={officers === 1 ? 'Police: 1 officer' : `Police: ${officers} officers`}>
      <AnswerLog lines={game.log} />
      <p className="m-0 mb-2">
        Health <span className="text-cash">{game.health}</span>
        {'  '}Guns <span className="text-cash">{game.guns}</span>
      </p>
      <div className="flex flex-wrap gap-x-2">
        <Command hotkey="R" label="Run" onPress={() => void answer('run')} disabled={busy} />
        <Command hotkey="F" label={armed ? 'Fight' : 'Fight (no gun)'} onPress={() => void answer('fight')} disabled={busy || !armed} />
        <Command hotkey="S" label="Surrender" onPress={() => void answer('surrender')} disabled={busy} />
      </div>
      <p className="m-0 mt-2 text-text">Surrender costs all your stock and 20 percent of your cash.</p>
      {problem && <p className="m-0 mt-2 text-cash" role="alert">{problem}</p>}
    </Window>
  );
}

export function OfferWindow({ game, act, busy }: Omit<DialogProps, 'onClose'> & { busy: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const answer = async (type: 'acceptOffer' | 'declineOffer') => setProblem(await act({ type }));
  useHotkeys({ y: () => void answer('acceptOffer'), n: () => void answer('declineOffer') }, !busy);
  if (!game.pending || game.pending.kind === 'police') return null;
  const offer = game.pending;
  const canPay = offer.price <= game.cash;
  return (
    <Window title={offer.kind === 'coat' ? 'A bigger coat' : 'A pistol'}>
      <AnswerLog lines={game.log.slice(-1)} />
      <p className="m-0 mb-2">
        Price <span className="text-cash">{money(offer.price)}</span>
        {'  '}Your cash <span className="text-cash">{money(game.cash)}</span>
      </p>
      <div className="flex flex-wrap gap-x-2">
        <Command hotkey="Y" label={canPay ? 'Yes, buy it' : 'Yes (not enough cash)'} onPress={() => void answer('acceptOffer')} disabled={busy || !canPay} />
        <Command hotkey="N" label="No" onPress={() => void answer('declineOffer')} disabled={busy} />
      </div>
      {problem && <p className="m-0 mt-2 text-cash" role="alert">{problem}</p>}
    </Window>
  );
}

export function FinishWindow({ game, act, onClose }: DialogProps) {
  const carried = Object.values(game.inventory).reduce((total, quantity) => total + (quantity ?? 0), 0);
  const finish = async () => {
    await act({ type: 'finish' });
    onClose();
  };
  useHotkeys({ y: () => void finish(), n: onClose });
  return (
    <Window title="Finish the game?" onClose={onClose}>
      <p className="m-0 mb-2">
        Your score will be <span className="text-cash">{money(game.cash + game.bank - game.debt)}</span>:
        cash plus bank, minus debt.
        {carried > 0 && ` The ${carried} units you carry count for nothing.`}
        {game.day < game.maxDays && ` You still have ${game.maxDays - game.day} days.`}
      </p>
      <div className="flex flex-wrap gap-x-2">
        <Command hotkey="Y" label="Yes, finish" onPress={() => void finish()} />
        <Command hotkey="N" label="No, keep playing" onPress={onClose} />
      </div>
    </Window>
  );
}

interface RestartWindowProps extends Omit<DialogProps, 'act'> {
  /** Starts the game again. Returns null on success or the reason for the refusal. */
  onRestart: () => Promise<string | null>;
  busy: boolean;
}

export const RestartWindow = ({ game, onRestart, onClose, busy }: RestartWindowProps) => {
  const [problem, setProblem] = useState<string | null>(null);
  // On success, a new game screen replaces this window.
  const restart = async () => setProblem(await onRestart());
  useHotkeys({ y: !busy && (() => void restart()), n: onClose });
  return (
    <Window title="Restart the game?" onClose={onClose}>
      <p className="m-0 mb-2">
        This game stops and gets no score. A new {game.maxDays}-day game starts on day 1 in{' '}
        {bankLocation(game)}, with new prices.
      </p>
      <div className="flex flex-wrap gap-x-2">
        <Command hotkey="Y" label={busy ? 'Working' : 'Yes, restart'} onPress={() => void restart()} disabled={busy} />
        <Command hotkey="N" label="No, keep playing" onPress={onClose} />
      </div>
      {problem && <p className="m-0 mt-2 text-cash" role="alert">{problem}</p>}
    </Window>
  );
};
