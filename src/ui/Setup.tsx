import { useState, type FormEvent } from 'react';
import { CITIES, CONFIG } from '../engine';
import type { GameClient, NewGameChoices } from '../client/types';
import { Command, Panel, useHotkeys } from './parts';

export const GAME_LENGTHS = [30, 60, 90] as const;

interface SetupProps {
  client: GameClient;
  problem: string | null;
  busy: boolean;
  onStart: (choices: NewGameChoices) => void;
  onScores: () => void;
  onLeave: () => void;
}

function Choice({ picked, onPick, children }: { picked: boolean; onPick: () => void; children: string }) {
  return (
    <button
      type="button"
      className={`pick w-auto ${picked ? 'bg-text text-ink' : ''}`}
      aria-pressed={picked}
      onClick={onPick}
    >
      {children}
    </button>
  );
}

export function Setup({ client, problem, busy, onStart, onScores, onLeave }: SetupProps) {
  const guest = client.mode === 'guest';
  const [playerName, setPlayerName] = useState(client.playerName === 'Guest' ? '' : client.playerName);
  const [maxDays, setMaxDays] = useState<number>(CONFIG.defaultDays);
  const [startCityId, setStartCityId] = useState<string>(CONFIG.defaultStartCityId);

  const start = (event?: FormEvent) => {
    event?.preventDefault();
    if (!busy) onStart({ playerName: playerName.trim() || client.playerName, maxDays, startCityId });
  };
  useHotkeys({ Enter: () => start(), h: onScores, Escape: onLeave });

  return (
    <div className="screen">
      <header className="bar flex justify-between gap-2">
        <span>Trappin'</span>
        <span>New game</span>
      </header>
      <form className="flex flex-1 flex-col px-[1ch] pb-2" onSubmit={start}>
        {guest ? (
          <Panel title="Your name">
            <input
              className="field max-w-[24ch]"
              value={playerName}
              onChange={(event) => setPlayerName(event.target.value)}
              maxLength={16}
              placeholder="Guest"
              aria-label="Your name"
              autoComplete="off"
            />
          </Panel>
        ) : (
          <p className="m-0 mt-2 text-bright">Signed in as {client.playerName}</p>
        )}

        <Panel title="Game length">
          <div className="flex flex-wrap gap-x-[1ch]">
            {GAME_LENGTHS.map((days) => (
              <Choice key={days} picked={days === maxDays} onPick={() => setMaxDays(days)}>
                {`${days} days`}
              </Choice>
            ))}
          </div>
          <p className="m-0 mt-1 text-text">Each length has its own score lists.</p>
        </Panel>

        <Panel title="Home city">
          <div className="flex flex-wrap gap-x-[1ch]">
            {CITIES.map((city) => (
              <Choice key={city.id} picked={city.id === startCityId} onPick={() => setStartCityId(city.id)}>
                {city.name}
              </Choice>
            ))}
          </div>
          <p className="m-0 mt-1 text-text">
            Your bank is only in your home city. You must come back to it to get your money out.
          </p>
        </Panel>

        {problem && (
          <p className="m-0 mt-3 text-danger" role="alert">
            {problem}
          </p>
        )}
        <div className="flex-1" />
      </form>
      <nav className="bar sticky bottom-0 flex flex-wrap gap-x-[1ch]" aria-label="Commands">
        <Command hotkey="Enter" label={busy ? 'Working' : 'Start game'} onPress={() => start()} disabled={busy} />
        <Command hotkey="H" label="Scores" onPress={onScores} />
        <Command hotkey="Esc" label="Leave" onPress={onLeave} />
      </nav>
    </div>
  );
}
