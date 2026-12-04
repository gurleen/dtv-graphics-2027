/** Turns what a wrestling console shows into the `game.apply` commands that write it. Pure. */

import { type Side, SIDES, type wrestling } from '@dtv/domain';
import { needsWrite, projected, TOLERANCE_MS, type Timer } from './commands';
import type { WrestlingBoard } from './wrestling-cg';

/** The field groups the wrestling feed can hold. `riding` is always held; `score` only with `--score=true`. */
export type WrestlingFeedGroup = 'clock' | 'score' | 'riding';

/**
 * The server's riding time for the bout on the mat as the feed last wrote it: the net of home over away, as of `at`.
 * The server banks it forward by itself, so this is the feed's copy of that arithmetic, rebased at every plan.
 */
export interface RidingModel {
  readonly net: number;
  readonly top: Side | null;
  /** Epoch ms `net` is as of. */
  readonly at: number;
}

export interface WrestlingSent {
  readonly clock: Timer | undefined;
  readonly riding: RidingModel | undefined;
  /** The last command of each absolute kind, as JSON, keyed by type. */
  readonly values: Readonly<Record<string, string>>;
}

export const NOTHING_WRESTLING_SENT: WrestlingSent = { clock: undefined, riding: undefined, values: {} };

export interface WrestlingCommands {
  readonly commands: wrestling.WrestlingCommand[];
  /** `sent` once these commands are written; keep the old one if the write fails. */
  readonly sent: WrestlingSent;
}

/** The console shows the advantage in whole seconds, so it can read up to this far behind the true value. */
const RIDING_PRECISION_MS = 1000;

/**
 * The console counts overtime on from 3. Only 1 to 3 are confirmed: 4 to 6 are a guess at how it numbers sudden
 * victory and the two tiebreakers, and any other number is left alone.
 */
const PERIOD: Readonly<Record<number, wrestling.Period>> = { 1: 1, 2: 2, 3: 3, 4: 'sv', 5: 'tb1', 6: 'tb2' };

/** What the console shows as one signed number, positive when home leads. */
const consoleNet = (advantage: NonNullable<WrestlingBoard['advantage']>) => (advantage.side === 'home' ? advantage.ms : advantage.side === 'away' ? -advantage.ms : 0);

/** The model moved to `now`: whoever is on top gains while the clock `timer` runs. */
function rebased(model: RidingModel, timer: Timer | undefined, now: number): RidingModel {
  if (model.top === null || !timer) return { ...model, at: now };
  const run = Math.max(0, projected(timer, model.at) - projected(timer, now));
  return { ...model, net: model.net + (model.top === 'home' ? run : -run), at: now };
}

/**
 * Everything is absolute, so a command that repeats the last one is left out. The clock is written at a start, a stop
 * or a jump, as in basketball. Riding time is the console's one net advantage: `top` is written when it changes, and
 * `riding` only when the server's own running total has drifted from the display by more than it can show, or on
 * any difference while the clock is stopped. Phase is the operator's, so it is never written.
 */
export function wrestlingCommandsFor(board: WrestlingBoard, sent: WrestlingSent, now: number, groups: readonly WrestlingFeedGroup[]): WrestlingCommands {
  const commands: wrestling.WrestlingCommand[] = [];
  const values = { ...sent.values };
  let { clock } = sent;
  let model = sent.riding && rebased(sent.riding, sent.clock, now);

  const absolute = (key: string, command: wrestling.WrestlingCommand) => {
    const body = JSON.stringify(command);
    if (values[key] === body) return;
    values[key] = body;
    commands.push(command);
  };

  if (groups.includes('clock')) {
    if (board.clock && needsWrite(clock, board.clock, board.clock.running, now)) {
      commands.push({ type: 'clockSet', remainingMs: board.clock.remainingMs, running: board.clock.running });
      clock = { remainingMs: board.clock.remainingMs, running: board.clock.running, at: now };
    }
    const period = board.period === undefined ? undefined : PERIOD[board.period];
    if (period !== undefined) absolute('period', { type: 'period', period });
  }

  if (groups.includes('score')) {
    for (const side of SIDES) {
      const score = board.score[side];
      if (score !== undefined) absolute(`score:${side}`, { type: 'score', side, value: score });
    }
  }

  if (groups.includes('riding') && board.advantage) {
    const { top } = board.advantage;
    absolute('top', { type: 'top', side: top });
    model = { net: model?.net ?? 0, top, at: now };
    const shown = consoleNet(board.advantage);
    const stopped = !clock?.running;
    const tolerance = stopped ? 0 : RIDING_PRECISION_MS + TOLERANCE_MS;
    if (!sent.riding || Math.abs(model.net - shown) > tolerance) {
      commands.push({ type: 'riding', ms: { home: Math.max(shown, 0), away: Math.max(-shown, 0) } });
      model = { ...model, net: shown };
    }
  }

  return { commands, sent: { clock, riding: model, values } };
}
