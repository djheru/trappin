import { useEffect, useRef, useState } from 'react';
import {
  DRUGS,
  currentCity,
  currentDistrict,
  isAtBank,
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
  TradeWindow,
  TravelWindow,
  type Act,
  type TradeMode,
} from './Dialogs';
import { Command, Cursor, Panel, money, useHotkeys } from './parts';

type Dialog =
  | { kind: 'trade'; mode: TradeMode; drug?: DrugId }
  | { kind: 'product'; drug: DrugId }
  | { kind: 'go' | 'travel' | 'lender' | 'bank' | 'finish' };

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
  onLeave: () => void;
}

const MESSAGES_KEPT = 40;

export function GameScreen({ client, game, onGame, onScores, onNewGame, onLeave }: GameScreenProps) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const nextId = useRef(0);
  const [messages, setMessages] = useState<Message[]>(() =>
    game.log.map((text) => ({ id: nextId.current++, text, fresh: true })),
  );
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'nearest' });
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
      h: onScores,
    },
    free && dialog === null,
  );
  useHotkeys({ n: onNewGame, h: onScores, q: onLeave }, !active);

  const carried = usedSpace(game);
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

        <div className="grid gap-x-[2ch] sm:grid-cols-[1fr_24ch]">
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

          <Panel title="You">
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-[2ch]">
              <dt>Cash</dt>
              <dd className="m-0 text-right text-cash">{money(game.cash)}</dd>
              <dt>Bank</dt>
              <dd className="m-0 text-right text-cash">{money(game.bank)}</dd>
              <dt>Debt</dt>
              <dd className={`m-0 text-right ${game.debt > 0 ? 'text-danger' : 'text-good'}`}>
                {money(game.debt)}
              </dd>
              <dt>Coat</dt>
              <dd className="m-0 text-right text-bright">
                {carried} of {game.capacity}
              </dd>
              <dt>Guns</dt>
              <dd className="m-0 text-right text-bright">{game.guns}</dd>
              <dt>Health</dt>
              <dd className={`m-0 text-right ${game.health < 40 ? 'text-danger' : 'text-bright'}`}>
                {game.health}
              </dd>
            </dl>
          </Panel>
        </div>

        <Panel title="News" className="flex min-h-[7.5em] flex-1 flex-col">
          <div className="max-h-[9.5em] flex-1 overflow-y-auto" aria-live="polite">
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
            <div ref={logEnd} />
          </div>
        </Panel>

        {!active && (
          <Panel title={game.status === 'dead' ? 'You died' : 'Game over'}>
            <p className="m-0">
              Final score <span className="text-cash">{money(score(game))}</span>
              {game.status === 'dead'
                ? '. A game that ends in death does not go on the score page.'
                : `, ${game.maxDays}-day game. It is on the score page.`}
            </p>
          </Panel>
        )}
      </main>

      <nav className="bar sticky bottom-0 flex flex-wrap gap-x-[1ch]" aria-label="Commands">
        {active ? (
          <>
            <Command hotkey="B" label="Buy" onPress={open({ kind: 'trade', mode: 'buy' })} disabled={!free} />
            <Command hotkey="S" label="Sell" onPress={open({ kind: 'trade', mode: 'sell' })} disabled={!free} />
            <Command hotkey="D" label="Dump" onPress={open({ kind: 'trade', mode: 'dump' })} disabled={!free} />
            <Command hotkey="G" label="Go" onPress={open({ kind: 'go' })} disabled={!free} />
            <Command hotkey="T" label="Travel" onPress={open({ kind: 'travel' })} disabled={!free} />
            <Command hotkey="L" label="Lender" onPress={open({ kind: 'lender' })} disabled={!free || !district.services} />
            <Command hotkey="K" label="Bank" onPress={open({ kind: 'bank' })} disabled={!free} />
            <Command hotkey="H" label="Scores" onPress={onScores} disabled={!free} />
            <Command hotkey="F" label="Finish" onPress={open({ kind: 'finish' })} disabled={!free} />
          </>
        ) : (
          <>
            <Command hotkey="N" label="New game" onPress={onNewGame} />
            <Command hotkey="H" label="Scores" onPress={onScores} />
            <Command hotkey="Q" label="Leave" onPress={onLeave} />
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
    </div>
  );
}
