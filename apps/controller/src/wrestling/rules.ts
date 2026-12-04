/**
 * The console's commands, built from the live state it is looking at. Each returns the
 * absolute commands one button sends, so a button and its key can never disagree and a
 * resend changes nothing.
 */

import { type Player, type Side, wrestling } from '@dtv/domain';

type Command = wrestling.WrestlingCommand;
type Live = wrestling.WrestlingLive;

const { OPERATOR, PERIOD_MS, WEIGHTS } = wrestling;

/** A new period's commands: the period, and its full clock, stopped. */
export const periodCommands = (period: wrestling.Period): Command[] => [
  { type: 'period', period },
  { type: 'clockSet', remainingMs: PERIOD_MS[period], running: false },
];

/** Puts `weight` on the mat. The first bout takes the dual live; a fresh clock comes too while the operator holds it. */
export function onMatCommands(live: Live, weight: wrestling.Weight): Command[] {
  return [
    { type: 'current', weight },
    ...(live.phase === 'pregame' ? [{ type: 'phase', phase: 'live' } as const] : []),
    ...(live.authority.clock === OPERATOR ? periodCommands(1) : []),
  ];
}

/**
 * Takes the bout off the mat without a result: it keeps its score and riding time and can go back on from the lineup.
 * A running clock the operator holds stops first, so riding time is banked to the bout it was earned in.
 */
export function offMatCommands(live: Live): Command[] {
  if (live.current === null) return [];
  const stop = live.authority.clock === OPERATOR && live.clock.running;
  return [...(stop ? [{ type: 'clock', action: 'stop' } as const] : []), { type: 'current', weight: null }];
}

/** Next bout: the one after the bout on the mat, or nothing after the last. */
export function nextBoutCommands(live: Live): Command[] {
  const next = wrestling.nextWeight(live);
  return next ? onMatCommands(live, next) : [];
}

/** The scoreboard's score for one side moved by `delta`, as the absolute `score` a console would send; null with no bout to score. */
export function scoreCommand(live: Live, side: Side, delta: number): Command | null {
  if (live.current === null) return null;
  const bout = live.bouts[live.current];
  if (bout.result) return null;
  const value = Math.max(0, bout.score[side] + delta);
  return value === bout.score[side] ? null : { type: 'score', side, value };
}

const weightRank = (weight: wrestling.Weight | null) => (weight === null ? WEIGHTS.length : WEIGHTS.indexOf(weight));

/** A side's picker for one weight: that weight's wrestlers first, then the rest in weight order, by name within a weight. */
export const pickerOrder = (roster: readonly Player[], weight: wrestling.Weight): Player[] =>
  [...roster].sort(
    (a, b) =>
      Number(b.weightClass === weight) - Number(a.weightClass === weight) ||
      weightRank(a.weightClass) - weightRank(b.weightClass) ||
      a.lastName.localeCompare(b.lastName) ||
      a.firstName.localeCompare(b.firstName),
  );

/** `3:36` or `0:07` to milliseconds; null for anything else. */
export function parseBoutClock(text: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(text.trim());
  return match ? (Number(match[1]) * 60 + Number(match[2])) * 1000 : null;
}

/** A rank as typed: blank clears it, 1 to 99 sets it; undefined for anything else. */
export function parseRank(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d{1,2}$/.test(trimmed)) return undefined;
  const rank = Number(trimmed);
  return rank >= 1 ? rank : undefined;
}
