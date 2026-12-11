import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DRUGS,
  currentCity,
  currentDistrict,
  isAtBank,
  policeChanceOfNextMove,
  score,
  usedSpace,
  type DrugId,
  type PublicGameState,
} from '../engine';
import type { GameClient } from '../client/types';
import {
  BankAwayWindow,
  BankWindow,
  FinishWindow,
  GoWindow,
  LenderWindow,
  OfferWindow,
  PoliceWindow,
  ProductWindow,
  RestartWindow,
  TradeWindow,
  TravelWindow,
  type Act,
  type TradeMode,
} from './Dialogs';
import { Command, Cursor, Panel, money, useHotkeys } from './parts';

type Dialog =
  | { kind: 'trade'; mode: TradeMode; drug?: DrugId }
  | { kind: 'product'; drug: DrugId }
  | { kind: 'go' | 'travel' | 'lender' | 'bank' | 'finish' | 'restart' };

interface Message {
  id: number;
  text: string;
  fresh: boolean;
}

interface GameScreenProps {
  client: GameClient;
  game: PublicGameState;
  onGame: (game: PublicGameState) => void;
  onScores: () => void;
  onNewGame: () => void;
  /** Starts the game again with the same options. Returns null on success or the reason for the refusal. */
  onRestart: () => Promise<string | null>;
  onLeave: () => void;
}

const MESSAGES_KEPT = 40;
/** The heat shows in red from this chance of police on the next move. */
const HIGH_HEAT = 0.5;

interface StatProps {
  label: string;
  /** The color class of the value. */
  tone: string;
  children: ReactNode;
}

/** One line of the "You" panel: the name on the left, the value on the right. */
const Stat = ({ label, tone, children }: StatProps) => (
  <div className="flex flex-wrap justify-between gap-x-[1ch]">
    <dt>{label}</dt>
    <dd className={`m-0 ml-auto ${tone}`}>{children}</dd>
  </div>
);

export function GameScreen({
  client,
  game,
  onGame,
  onScores,
  onNewGame,
  onRestart,
  onLeave,
}: GameScreenProps) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const nextId = useRef(0);
  const [messages, setMessages] = useState<Message[]>(() =>
    game.log.map((text) => ({ id: nextId.current++, text, fresh: true })),
  );
  const [restartProblem, setRestartProblem] = useState<string | null>(null);
  const news = useRef<HTMLDivElement>(null);
  const pageEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Show the newest message. Then show the panels below the news, down to the key bar.
    if (news.current) news.current.scrollTop = news.current.scrollHeight;
    pageEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  const working = useRef(false);
  const act: Act = async (action) => {
    if (working.current) return 'Wait for the last action to finish.';
    working.current = true;
    setBusy(true);
    try {
      const result = await client.act(action);
      if (!result.ok) return result.message;
      onGame(result.game);
      setMessages((before) =>
        [
          ...before.map((message) => ({ ...message, fresh: false })),
          ...result.game.log.map((text) => ({ id: nextId.current++, text, fresh: true })),
        ].slice(-MESSAGES_KEPT),
      );
      return null;
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  /** Starts the game again. Returns null on success or the reason for the refusal. */
  const restart = async (): Promise<string | null> => {
    if (working.current) return 'Wait for the last action to finish.';
    working.current = true;
    setBusy(true);
    try {
      // On success, a new game screen replaces this one.
      return await onRestart();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  const restartNow = async () => setRestartProblem(await restart());

  const city = currentCity(game);
  const district = currentDistrict(game);
  const atBank = isAtBank(game);
  const active = game.status === 'active';
  const mustAnswer = game.pending !== null;
  // Dialog windows stay open while an action is sent, so they can show a refusal.
  const canAsk = active && !mustAnswer;
  const free = canAsk && !busy;
  const open = (next: Dialog) => () => setDialog(next);
  const close = () => setDialog(null);

  useHotkeys(
    {
      b: open({ kind: 'trade', mode: 'buy' }),
      s: open({ kind: 'trade', mode: 'sell' }),
      d: open({ kind: 'trade', mode: 'dump' }),
      g: open({ kind: 'go' }),
      t: open({ kind: 'travel' }),
      l: district.services && open({ kind: 'lender' }),
      k: open({ kind: 'bank' }),
      f: open({ kind: 'finish' }),
      r: open({ kind: 'restart' }),
      h: onScores,
    },
    free && dialog === null,
  );
  useHotkeys(
    { n: onNewGame, r: () => void restartNow(), h: onScores, q: onLeave },
    !active && !busy,
  );

  const carried = usedSpace(game);
  const heat = policeChanceOfNextMove(game);
  const rows = DRUGS.filter(
    (drug) => game.market[drug.id] !== undefined || (game.inventory[drug.id] ?? 0) > 0,
  );

  return (
    <div className="screen">
      <header className="bar flex justify-between gap-2">
        <span>Trappin'</span>
        <span>
          Day {game.day} of {game.maxDays}
        </span>
      </header>

      <main className="flex flex-1 flex-col px-[1ch] pb-2">
        <p className="m-0 mt-2 text-bright">
          {district.name}, {city.name}
          <span className="text-text">
            {atBank ? '  lender, your bank' : district.services ? '  lender' : ''}
          </span>
        </p>

        <Panel title="Market">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left text-text">
                <th className="font-normal">Product</th>
                <th className="text-right font-normal">Price</th>
                <th className="w-[7ch] text-right font-normal">Have</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((drug) => {
                const price = game.market[drug.id];
                const held = game.inventory[drug.id] ?? 0;
                return (
                  <tr key={drug.id}>
                    <td colSpan={3} className="p-0">
                      <button
                        type="button"
                        className="pick"
                        disabled={!free}
                        onClick={open({ kind: 'product', drug: drug.id })}
                        aria-label={`${drug.name}, ${price === undefined ? 'no trade here' : money(price)}, you have ${held}`}
                      >
                        <span className="flex-1 text-bright">{drug.name}</span>
                        <span className={price === undefined ? 'text-rule' : 'text-cash'}>
                          {price === undefined ? 'no trade' : money(price)}
                        </span>
                        <span className="w-[6ch] text-right text-good">{held > 0 ? held : ''}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>

        <Panel title="News" className="flex min-h-[7.5em] flex-1 flex-col">
          <div ref={news} className="max-h-[9.5em] flex-1 overflow-y-auto" aria-live="polite">
            {messages.map((message) => (
              <p key={message.id} className={`m-0 ${message.fresh ? 'text-bright' : ''}`}>
                {message.text}
              </p>
            ))}
            {active && (
              <p className="m-0 text-good">
                {busy ? 'Working' : 'What now?'}
                <Cursor />
              </p>
            )}
          </div>
        </Panel>

        {/*
          Two groups: money and heat, then equipment. The groups are columns
          on a narrow screen and rows on a wide screen.
        */}
        <Panel title="You">
          <dl className="m-0 grid grid-flow-col grid-cols-2 grid-rows-4 gap-x-[2ch] sm:grid-flow-row sm:grid-cols-4 sm:grid-rows-none sm:gap-x-[3ch]">
            <Stat label="Cash" tone="text-cash">
              {money(game.cash)}
            </Stat>
            <Stat label="Bank" tone="text-cash">
              {money(game.bank)}
            </Stat>
            <Stat label="Debt" tone={game.debt > 0 ? 'text-danger' : 'text-good'}>
              {money(game.debt)}
            </Stat>
            {/* The chance that police stop the player on the next move in this city. */}
            <Stat label="Heat" tone={heat >= HIGH_HEAT ? 'text-danger' : 'text-bright'}>
              {Math.round(heat * 100)}%
            </Stat>
            <Stat label="Coat" tone="text-bright">
              {carried} of {game.capacity}
            </Stat>
            <Stat label="Guns" tone="text-bright">
              {game.guns}
            </Stat>
            <Stat label="Health" tone={game.health < 40 ? 'text-danger' : 'text-bright'}>
              {game.health}
            </Stat>
          </dl>
        </Panel>

        {!active && (
          <Panel title={game.status === 'dead' ? 'You died' : 'Game over'}>
            <p className="m-0">
              Final score <span className="text-cash">{money(score(game))}</span>
              {game.status === 'dead'
                ? '. A game that ends in death does not go on the score page.'
                : `, ${game.maxDays}-day game. It is on the score page.`}
            </p>
            {restartProblem && (
              <p className="m-0 mt-1 text-danger" role="alert">
                {restartProblem}
              </p>
            )}
          </Panel>
        )}
        <div ref={pageEnd} className="page-end" />
      </main>

      <nav className="bar key-bar" aria-label="Commands">
        {active ? (
          <>
            <Command hotkey="B" label="Buy" onPress={open({ kind: 'trade', mode: 'buy' })} disabled={!free} />
            <Command hotkey="S" label="Sell" onPress={open({ kind: 'trade', mode: 'sell' })} disabled={!free} />
            <Command hotkey="D" label="Dump" onPress={open({ kind: 'trade', mode: 'dump' })} disabled={!free} />
            <Command hotkey="G" label="Go" onPress={open({ kind: 'go' })} disabled={!free} />
            <Command hotkey="T" label="Travel" onPress={open({ kind: 'travel' })} disabled={!free} />
            <Command hotkey="L" label="Lender" onPress={open({ kind: 'lender' })} disabled={!free || !district.services} />
            {/* On a phone, the first row of keys ends here. */}
            <span className="key-break" aria-hidden="true" />
            <Command hotkey="K" label="Bank" onPress={open({ kind: 'bank' })} disabled={!free} />
            <Command hotkey="H" label="Scores" onPress={onScores} disabled={!free} />
            <Command hotkey="F" label="Finish" onPress={open({ kind: 'finish' })} disabled={!free} />
            <Command hotkey="R" label="Restart" onPress={open({ kind: 'restart' })} disabled={!free} />
          </>
        ) : (
          <>
            <Command hotkey="N" label="New game" onPress={onNewGame} disabled={busy} />
            <Command hotkey="R" label={busy ? 'Working' : 'Restart'} onPress={() => void restartNow()} disabled={busy} />
            <Command hotkey="H" label="Scores" onPress={onScores} disabled={busy} />
            <Command hotkey="Q" label="Leave" onPress={onLeave} disabled={busy} />
          </>
        )}
      </nav>

      {active && game.pending?.kind === 'police' && <PoliceWindow game={game} act={act} busy={busy} />}
      {active && game.pending && game.pending.kind !== 'police' && (
        <OfferWindow game={game} act={act} busy={busy} />
      )}

      {canAsk && dialog?.kind === 'trade' && (
        <TradeWindow game={game} act={act} onClose={close} mode={dialog.mode} drug={dialog.drug} />
      )}
      {canAsk && dialog?.kind === 'product' && (
        <ProductWindow
          game={game}
          onClose={close}
          drug={dialog.drug}
          onMode={(mode) => setDialog({ kind: 'trade', mode, drug: dialog.drug })}
        />
      )}
      {canAsk && dialog?.kind === 'go' && <GoWindow game={game} act={act} onClose={close} />}
      {canAsk && dialog?.kind === 'travel' && (
        <TravelWindow game={game} act={act} onClose={close} />
      )}
      {canAsk && dialog?.kind === 'lender' && <LenderWindow game={game} act={act} onClose={close} />}
      {canAsk && dialog?.kind === 'bank' &&
        (atBank ? (
          <BankWindow game={game} act={act} onClose={close} />
        ) : (
          <BankAwayWindow game={game} onClose={close} />
        ))}
      {canAsk && dialog?.kind === 'finish' && (
        <FinishWindow game={game} act={act} onClose={close} />
      )}
      {canAsk && dialog?.kind === 'restart' && (
        <RestartWindow game={game} onRestart={restart} onClose={close} busy={busy} />
      )}
    </div>
  );
}
