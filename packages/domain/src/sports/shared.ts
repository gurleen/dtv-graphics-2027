/** What every sport module shares: the server-anchored clock, the operator source, and the reducer's result. */

import { z } from 'zod';
import { SourceId } from '../ids';
import type { EpochMs } from '../primitives';

const count = z.number().int().nonnegative();

/**
 * A countdown anchored on the server's clock. Nothing ticks it: the display is computed
 * from `remainingMs` and `since` at projection time, so a restart or a reconnect cannot
 * lose time, and every renderer shows the same value.
 */
export const Clock = z.discriminatedUnion('running', [
  z.object({ running: z.literal(false), remainingMs: count }),
  z.object({ running: z.literal(true), remainingMs: count, since: z.number() }),
]);
export type Clock = z.infer<typeof Clock>;

export const remainingAt = (clock: Clock, now: EpochMs): number =>
  clock.running ? Math.max(0, clock.remainingMs - (now - clock.since)) : clock.remainingMs;

/** When a running clock reaches zero. */
export const expiresAt = (clock: Clock): EpochMs | null => (clock.running ? clock.since + clock.remainingMs : null);

export const startClock = (clock: Clock, now: EpochMs): Clock =>
  clock.running ? clock : { running: true, remainingMs: clock.remainingMs, since: now };

export const stopClock = (clock: Clock, now: EpochMs): Clock =>
  clock.running ? { running: false, remainingMs: remainingAt(clock, now) } : clock;

export const setClock = (remainingMs: number, running: boolean, now: EpochMs): Clock =>
  running ? { running: true, remainingMs, since: now } : { running: false, remainingMs };

export type ApplyResult<L, G extends string = string> =
  | { readonly ok: true; readonly live: L }
  | { readonly ok: false; readonly reason: 'not-authority'; readonly group: G | 'operator' };

export const OPERATOR = SourceId.parse('operator');

/** `holds` is false for a stat that would print a zero, so a lower third that picks stats for itself leaves it out. */
export type StatDef<T> = { readonly label: string; readonly value: (stats: T) => string; readonly holds: (stats: T) => boolean };

/** The first `max` stats of a catalogue that hold for `stats`, in the catalogue's order of importance. */
export const relevantStats = <K extends string, T>(catalogue: Record<K, StatDef<T>>, stats: T, max = 4): K[] =>
  (Object.keys(catalogue) as K[]).filter((key) => catalogue[key].holds(stats)).slice(0, max);
