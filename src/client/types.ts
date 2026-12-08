import type { Action, PublicGameState, ScoreEntry } from '../engine';

export type Result =
  | { ok: true; game: PublicGameState }
  | { ok: false; code: string; message: string };

export interface NewGameChoices {
  playerName: string;
  maxDays: number;
  startCityId: string;
}

export interface ScoreLists {
  mine: ScoreEntry[];
  everyone: ScoreEntry[];
}

/**
 * The screens talk to the game through this interface.
 * Guest play runs the engine in the browser. Online play calls the server.
 */
export interface GameClient {
  mode: 'guest' | 'online';
  playerName: string;
  /** The game in progress, or null. */
  resume(): Promise<PublicGameState | null>;
  start(choices: NewGameChoices): Promise<Result>;
  act(action: Action): Promise<Result>;
  scores(maxDays: number): Promise<ScoreLists>;
}
