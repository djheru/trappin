import { useEffect, useState } from 'react';
import { findCity, type ScoreEntry } from '../engine';
import type { GameClient, ScoreLists } from '../client/types';
import { GAME_LENGTHS } from './Setup';
import { Command, Panel, money, useHotkeys } from './parts';

interface ScoresProps {
  client: GameClient;
  /** The game length to show first. */
  firstLength: number;
  onBack: () => void;
}

function ScoreTable({ entries, showName }: { entries: ScoreEntry[]; showName: boolean }) {
  if (entries.length === 0) {
    return <p className="m-0 text-text">No finished games yet. Finish a game to get on this list.</p>;
  }
  return (
    <ol className="m-0 list-none p-0">
      {entries.map((entry, index) => (
        <li key={`${entry.playerId}-${entry.finishedAt}-${index}`} className="flex gap-[1ch]">
          <span className="w-[3ch] text-right text-key">{index + 1}.</span>
          <span className="flex-1 truncate text-bright">
            {showName ? entry.playerName : (findCity(entry.homeCityId)?.name ?? entry.homeCityId)}
          </span>
          <span className="text-cash">{money(entry.score)}</span>
          <span className="hidden text-text sm:inline">{entry.finishedAt.slice(0, 10)}</span>
        </li>
      ))}
    </ol>
  );
}

export function Scores({ client, firstLength, onBack }: ScoresProps) {
  const lengths = GAME_LENGTHS.includes(firstLength as (typeof GAME_LENGTHS)[number])
    ? [...GAME_LENGTHS]
    : [...GAME_LENGTHS, firstLength];
  const [maxDays, setMaxDays] = useState(firstLength);
  const [lists, setLists] = useState<ScoreLists | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLists(null);
    setProblem(null);
    client
      .scores(maxDays)
      .then((loaded) => current && setLists(loaded))
      .catch(() => current && setProblem('The scores did not load. Check your connection and open this page again.'));
    return () => {
      current = false;
    };
  }, [client, maxDays]);

  const keys: Record<string, () => void> = { Escape: onBack, b: onBack };
  lengths.forEach((days, index) => {
    keys[String(index + 1)] = () => setMaxDays(days);
  });
  useHotkeys(keys);

  const guest = client.mode === 'guest';
  return (
    <div className="screen">
      <header className="bar flex justify-between gap-2">
        <span>Trappin'</span>
        <span>Scores, {maxDays}-day games</span>
      </header>
      <main className="flex flex-1 flex-col px-[1ch] pb-2">
        {problem && (
          <p className="m-0 mt-3 text-danger" role="alert">
            {problem}
          </p>
        )}
        {!lists && !problem && <p className="m-0 mt-3 text-good">Loading scores</p>}
        {lists && (
          <div className="grid gap-x-[2ch] md:grid-cols-2">
            <Panel title="Your top 10">
              <ScoreTable entries={lists.mine} showName={false} />
            </Panel>
            <Panel title="Top 10, all players">
              {guest ? (
                <p className="m-0 text-text">
                  Guest scores stay on this device. Sign in to see the scores of all players and to
                  put your own on the list.
                </p>
              ) : (
                <ScoreTable entries={lists.everyone} showName />
              )}
            </Panel>
          </div>
        )}
      </main>
      <nav className="bar sticky bottom-0 flex flex-wrap gap-x-[1ch]" aria-label="Commands">
        {lengths.map((days, index) => (
          <Command key={days} hotkey={String(index + 1)} label={`${days} days`} onPress={() => setMaxDays(days)} />
        ))}
        <Command hotkey="B" label="Back" onPress={onBack} />
      </nav>
    </div>
  );
}
