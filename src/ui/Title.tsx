import { Command, Cursor, useHotkeys } from './parts';

interface TitleProps {
  onlineAvailable: boolean;
  onGuest: () => void;
  onSignIn: () => void;
}

export function Title({ onlineAvailable, onGuest, onSignIn }: TitleProps) {
  useHotkeys({ g: onGuest, s: onlineAvailable && onSignIn });
  return (
    <div className="screen">
      <main className="flex flex-1 flex-col justify-center px-[2ch] py-6">
        <p className="m-0 text-text">C:\GAMES&gt;trappin</p>
        <h1 className="title-word mt-4">Trappin'</h1>
        <p className="mt-6 mb-0 max-w-[52ch] text-bright">
          You have $2,000, a coat with 100 pockets, and a $5,500 debt that grows every day. Buy low.
          Sell high. Work nine cities before the days are gone.
        </p>
        <p className="mt-2 mb-0 text-text">One player. Keyboard or touch.</p>

        <div className="mt-6 flex flex-col items-start">
          <Command hotkey="G" label="Play as a guest (scores stay on this device)" onPress={onGuest} />
          <Command
            hotkey="S"
            label={
              onlineAvailable
                ? 'Sign in (scores go on the shared score page)'
                : 'Sign in (not set up on this copy of the game)'
            }
            onPress={onSignIn}
            disabled={!onlineAvailable}
          />
        </div>
        <p className="mt-4 mb-0 text-good">
          Press G{onlineAvailable ? ' or S' : ''}
          <Cursor />
        </p>
      </main>
      <footer className="bar">A game about crime. It is fiction. For adults.</footer>
    </div>
  );
}
