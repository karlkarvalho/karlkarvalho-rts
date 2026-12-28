import type { Saying } from '../net/protocol';
import type { Command, GameEvent, PlayerId, Reason } from '../sim/types';
import type { PlayerView } from '../sim/vision';

/**
 * The page's only link to a match. Here the match runs in the page; played with
 * other people it will run on a server, behind this same shape.
 */
export interface Session {
  readonly me: PlayerId;
  /** Gives an order; the reason comes back when it is refused. */
  send(c: Command): Reason | null;
  /** Whether an order would be taken, without giving it. */
  check(c: Command): Reason | null;
  /** The match now, and one step before, to draw smoothly between the two. */
  view(): PlayerView;
  prevView(): PlayerView;
  /** How far between those two we are, 0 to 1. */
  alpha(): number;
  /** Everything that happened since the last call. */
  takeEvents(): GameEvent[];
  /** The player said something, where whoever hears it is played here. */
  told?(what: Saying): void;
  update(dt: number): void;
  pause(on: boolean): void;
  dispose(): void;
}
