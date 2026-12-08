import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './signin.css';
import { Amplify } from 'aws-amplify';
import { fetchUserAttributes } from 'aws-amplify/auth';
import { useEffect } from 'react';
import { createRemoteClient } from './client/remote';
import type { GameClient } from './client/types';
import { amplifyOutputs } from './outputs';
import { Command, useHotkeys } from './ui/parts';

// This file loads only when the player chooses to sign in, so guest play
// does not download the Amplify libraries.

if (amplifyOutputs) Amplify.configure(amplifyOutputs);

interface SignedInProps {
  userId: string;
  signOut: () => void;
  onReady: (client: GameClient, signOut: () => void) => void;
}

function SignedIn({ userId, signOut, onReady }: SignedInProps) {
  useEffect(() => {
    let current = true;
    fetchUserAttributes()
      .then((attributes) => attributes.preferred_username ?? attributes.email?.split('@')[0] ?? 'Player')
      .catch(() => 'Player')
      .then((name) => {
        if (current) onReady(createRemoteClient(userId, name.slice(0, 16)), signOut);
      });
    return () => {
      current = false;
    };
    // The game client is made one time for each sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  return <p className="m-0 p-[2ch] text-good">Loading your game</p>;
}

interface OnlineProps {
  onReady: (client: GameClient, signOut: () => void) => void;
  onBack: () => void;
}

export default function Online({ onReady, onBack }: OnlineProps) {
  useHotkeys({ Escape: onBack });
  return (
    <div className="screen">
      <header className="bar flex justify-between gap-2">
        <span>Trappin'</span>
        <span>Sign in</span>
      </header>
      <main className="flex flex-1 flex-col justify-center px-[1ch] py-4">
        <Authenticator
          signUpAttributes={['preferred_username']}
          formFields={{
            signUp: {
              preferred_username: {
                label: 'Player name',
                placeholder: 'The name on the score page',
                order: 1,
              },
            },
          }}
        >
          {({ signOut, user }) =>
            user ? (
              <SignedIn userId={user.userId} signOut={() => signOut?.()} onReady={onReady} />
            ) : (
              <p className="m-0">Sign in to play.</p>
            )
          }
        </Authenticator>
      </main>
      <nav className="bar sticky bottom-0" aria-label="Commands">
        <Command hotkey="Esc" label="Back" onPress={onBack} />
      </nav>
    </div>
  );
}
