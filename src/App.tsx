import { Suspense, lazy, useState } from 'react';
import { createLocalClient } from './client/local';
import { restartChoices } from './client/restart';
import type { GameClient, NewGameChoices } from './client/types';
import { CONFIG, type PublicGameState } from './engine';
import { amplifyOutputs } from './outputs';
import { GameScreen } from './ui/Game';
import { Scores } from './ui/Scores';
import { Setup } from './ui/Setup';
import { Title } from './ui/Title';

const Online = lazy(() => import('./Online'));

type Stage = 'title' | 'signin' | 'loading' | 'setup' | 'game';

export function App() {
  const [stage, setStage] = useState<Stage>('title');
  const [showScores, setShowScores] = useState(false);
  const [client, setClient] = useState<GameClient | null>(null);
  const [signOut, setSignOut] = useState<(() => void) | null>(null);
  const [game, setGame] = useState<PublicGameState | null>(null);
  const [gameNumber, setGameNumber] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const enter = async (next: GameClient, leave: (() => void) | null) => {
    setClient(next);
    setSignOut(() => leave);
    setStage('loading');
    const saved = await next.resume().catch(() => null);
    setGame(saved);
    setStage(saved ? 'game' : 'setup');
  };

  /** Starts a game. Returns null on success or the reason for the refusal. */
  const begin = async (player: GameClient, choices: NewGameChoices): Promise<string | null> => {
    const result = await player.start(choices);
    if (!result.ok) return result.message;
    setGame(result.game);
    // A new number makes a new game screen, so the old news does not stay.
    setGameNumber((count) => count + 1);
    setStage('game');
    return null;
  };

  const start = async (choices: NewGameChoices) => {
    if (!client) return;
    setBusy(true);
    setProblem(null);
    setProblem(await begin(client, choices));
    setBusy(false);
  };

  const leave = () => {
    signOut?.();
    setClient(null);
    setSignOut(null);
    setGame(null);
    setProblem(null);
    setShowScores(false);
    setStage('title');
  };

  if (showScores && client) {
    return (
      <Scores
        client={client}
        firstLength={game?.maxDays ?? CONFIG.defaultDays}
        onBack={() => setShowScores(false)}
      />
    );
  }

  switch (stage) {
    case 'title':
      return (
        <Title
          onlineAvailable={amplifyOutputs !== undefined}
          onGuest={() => void enter(createLocalClient(), null)}
          onSignIn={() => setStage('signin')}
        />
      );
    case 'signin':
      return (
        <Suspense fallback={<p className="m-0 p-[2ch] text-good">Loading</p>}>
          <Online onReady={(next, out) => void enter(next, out)} onBack={() => setStage('title')} />
        </Suspense>
      );
    case 'setup':
      return client ? (
        <Setup
          client={client}
          problem={problem}
          busy={busy}
          onStart={(choices) => void start(choices)}
          onScores={() => setShowScores(true)}
          onLeave={leave}
        />
      ) : null;
    case 'game':
      return client && game ? (
        <GameScreen
          key={gameNumber}
          client={client}
          game={game}
          onGame={setGame}
          onScores={() => setShowScores(true)}
          onNewGame={() => setStage('setup')}
          onRestart={() => begin(client, restartChoices(game, client.playerName))}
          onLeave={leave}
        />
      ) : null;
    default:
      return <p className="m-0 p-[2ch] text-good">Loading</p>;
  }
}
