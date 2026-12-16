/**
 * Everything wrestling-specific: a dual meet's live state, the commands that change it, the
 * scoring rules, and the formatting broadcast text needs. Pure; no IO.
 *
 * A dual is ten bouts, one per weight, wrestled in weight order from a start weight that
 * changes each night. The scoreboard's score reaches air through a scoring mode: `direct`
 * airs a change at once, `call` holds a gain off air until an operator names the move, lets
 * it go without one, or its hold runs out. What is on air, the bout order and the dual score
 * are derived, never stored, and a hold runs out by the server's clock with no command, so
 * the same state reads the same after a restart.
 *
 * Commands set absolute values, as basketball's do. The ones that act on a held change name
 * it by its side and time, so a resend finds nothing left to release.
 */

import { z } from 'zod';
import { GameId, PlayerId, SourceId } from '../ids';
import { Color, type EpochMs, Side, type Sides, sides } from '../primitives';
import type { ProgramOf } from '../programs';
import { type ApplyResult, Clock, expiresAt, OPERATOR, relevantStats, remainingAt, setClock, startClock, stopClock, type StatDef } from './shared';

export { type ApplyResult, Clock, OPERATOR, relevantStats, remainingAt } from './shared';

type WrestlingProgram = ProgramOf<'wrestling'>;

const count = z.number().int().nonnegative();

/** The ten NCAA weight classes, in the order every list runs. */
export const WEIGHTS = ['125', '133', '141', '149', '157', '165', '174', '184', '197', '285'] as const;
export const Weight = z.enum(WEIGHTS);
export type Weight = z.infer<typeof Weight>;

/** Bout order from the night's start weight, wrapping from 285 back to 125. */
export const boutOrder = (start: Weight): Weight[] => {
  const from = WEIGHTS.indexOf(start);
  return [...WEIGHTS.slice(from), ...WEIGHTS.slice(0, from)];
};

/** The bout after the one on the mat, the start weight before any, or null after the last. */
export const nextWeight = (live: Pick<WrestlingLive, 'startWeight' | 'current'>): Weight | null => {
  const order = boutOrder(live.startWeight);
  if (live.current === null) return order[0]!;
  return order[order.indexOf(live.current) + 1] ?? null;
};

/** What a call scores and how the bug spells it. The one table of call points; `callsFor` reads it. */
export const CALLS = {
  takedown: { label: 'Takedown', points: [3] },
  escape: { label: 'Escape', points: [1] },
  reversal: { label: 'Reversal', points: [2] },
  nearFall: { label: 'Near Fall', points: [2, 3, 4] },
  penalty: { label: 'Penalty', points: [1, 2] },
  stalling: { label: 'Stalling', points: [1] },
  ridingTime: { label: 'Riding Time', points: [1] },
} as const satisfies Record<string, { label: string; points: readonly number[] }>;
export type Call = keyof typeof CALLS;
export const Call = z.enum(Object.keys(CALLS) as [Call, ...Call[]]);

/** The calls an operator is offered for a change of `points`, in the table's order. Empty for a change no single move scores. */
export const callsFor = (points: number): Call[] =>
  (Object.keys(CALLS) as Call[]).filter((call) => (CALLS[call].points as readonly number[]).includes(points));

/** Margins at which a decision becomes a major decision and a technical fall. */
const MAJOR_MARGIN = 8;
const TECH_FALL_MARGIN = 15;

/**
 * How a bout was won, with its code and the team points it earns: the one table of team
 * points. The values follow the 2023-24 NCAA rule changes and have not been checked against the current rule book.
 */
export const RESULT_KINDS = {
  decision: { code: 'DEC', teamPoints: 3 },
  major: { code: 'MD', teamPoints: 4 },
  techFall: { code: 'TF', teamPoints: 5 },
  fall: { code: 'FALL', teamPoints: 6 },
  forfeit: { code: 'FOR', teamPoints: 6 },
  default: { code: 'INJ', teamPoints: 6 },
  disqualification: { code: 'DQ', teamPoints: 6 },
} as const satisfies Record<string, { code: string; teamPoints: number }>;
export type ResultKind = keyof typeof RESULT_KINDS;

/**
 * A confirmed bout result. A decision carries its final score, and its margin decides
 * whether it is a decision, a major decision or a technical fall; a fall carries the match
 * time it came at.
 */
export const Result = z.discriminatedUnion('type', [
  z
    .object({ type: z.literal('decision'), winner: Side, score: sides(count) })
    .refine((result) => result.score[result.winner] > result.score[result.winner === 'away' ? 'home' : 'away'], 'the winner must lead'),
  z.object({ type: z.literal('fall'), winner: Side, atMs: count }),
  z.object({ type: z.literal('forfeit'), winner: Side }),
  z.object({ type: z.literal('default'), winner: Side }),
  z.object({ type: z.literal('disqualification'), winner: Side }),
]);
export type Result = z.infer<typeof Result>;

const OPPONENT = { away: 'home', home: 'away' } as const satisfies Record<Side, Side>;

export const resultKind = (result: Result): ResultKind => {
  if (result.type !== 'decision') return result.type;
  const margin = result.score[result.winner] - result.score[OPPONENT[result.winner]];
  return margin >= TECH_FALL_MARGIN ? 'techFall' : margin >= MAJOR_MARGIN ? 'major' : 'decision';
};

export const teamPoints = (result: Result): number => RESULT_KINDS[resultKind(result)].teamPoints;

/** A result's code and its detail, as a graphic sets them apart: `DEC` and `8-5`, `FALL` and `4:12`, `FOR` and nothing. */
export const resultParts = (result: Result): { readonly code: string; readonly detail: string } => {
  const { code } = RESULT_KINDS[resultKind(result)];
  if (result.type === 'decision') return { code, detail: `${result.score[result.winner]}-${result.score[OPPONENT[result.winner]]}` };
  if (result.type === 'fall') return { code, detail: formatBoutClock(result.atMs) };
  return { code, detail: '' };
};

/** `DEC 8-5`, `MD 12-3`, `TF 19-4`, `FALL 4:12`, `FOR`: the winner's score first. */
export const resultCode = (result: Result): string => {
  const { code, detail } = resultParts(result);
  return detail ? `${code} ${detail}` : code;
};

/** A wrestler's season: the record, and how many wins came by fall, technical fall and major decision. */
export const WrestlingPlayerSeasonStats = z.object({
  sport: z.literal('wrestling'),
  wins: count.default(0),
  losses: count.default(0),
  falls: count.default(0),
  techFalls: count.default(0),
  majors: count.default(0),
});
export type WrestlingPlayerSeasonStats = z.infer<typeof WrestlingPlayerSeasonStats>;

/** `16-1`. */
export const recordOf = (stats: Pick<WrestlingPlayerSeasonStats, 'wins' | 'losses'>): string => `${stats.wins}-${stats.losses}`;

/** The stats a wrestler lower third can pick for a season, by key, most important first. */
export const WRESTLER_SEASON_STATS = {
  record: { label: 'Record', value: recordOf, holds: (s) => s.wins + s.losses > 0 },
  falls: { label: 'Falls', value: (s) => String(s.falls), holds: (s) => s.falls > 0 },
  techFalls: { label: 'Tech Falls', value: (s) => String(s.techFalls), holds: (s) => s.techFalls > 0 },
  majors: { label: 'Majors', value: (s) => String(s.majors), holds: (s) => s.majors > 0 },
} as const satisfies Record<string, StatDef<WrestlingPlayerSeasonStats>>;
export type WrestlerSeasonStatKey = keyof typeof WRESTLER_SEASON_STATS;

/** Regulation, then sudden victory and the two tiebreakers. */
export const PERIODS = [1, 2, 3, 'sv', 'tb1', 'tb2'] as const;
export const Period = z.literal(PERIODS);
export type Period = z.infer<typeof Period>;

/** Each period's length: the first is three minutes, sudden victory one, a tiebreaker thirty seconds. */
export const PERIOD_MS = { 1: 180_000, 2: 120_000, 3: 120_000, sv: 60_000, tb1: 30_000, tb2: 30_000 } as const satisfies Record<Period, number>;

const PERIOD_LABELS = { 1: '1st', 2: '2nd', 3: '3rd', sv: 'SV', tb1: 'TB1', tb2: 'TB2' } as const satisfies Record<Period, string>;

/** `1st`, `2nd`, `3rd`, `SV`, `TB1`, `TB2`. */
export const periodLabel = (period: Period): string => PERIOD_LABELS[period];

/** `2:59`, `0:07`: the bout clock and every match time, in whole seconds. */
export const formatBoutClock = (ms: number): string => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** The ankle bands. One side wears red and the other green; the bug's score cells take these colours. */
export const BAND_COLORS = { red: Color.parse('#d42e2e'), green: Color.parse('#1e9e4a') } as const;
export type Band = keyof typeof BAND_COLORS;

export const bandOf = (live: Pick<WrestlingLive, 'redSide'>, side: Side): Band => (side === live.redSide ? 'red' : 'green');

/** A scoreboard gain held off air in call mode. `at` is when the scoreboard showed it, and with its side it names the change. */
export const Held = z.object({ side: Side, points: z.number().int().positive(), at: z.number() });
export type Held = z.infer<typeof Held>;

/**
 * Riding time is time on top while the bout clock runs. `ms` is what each side has banked;
 * while someone is on top, `mark` is the clock's remaining time when their run was last
 * banked, so the run so far is `mark` less the clock now and it stops when the clock does.
 */
export const Riding = z.object({ ms: sides(count), top: Side.nullable(), mark: count.nullable() });
export type Riding = z.infer<typeof Riding>;

export const Bout = z.object({
  away: PlayerId.nullable(),
  home: PlayerId.nullable(),
  /** Set by the operator when the bug should leave up next for the bout itself; nothing sets it on its own. */
  started: z.boolean(),
  /** What the scoreboard says. What is on air is this less what is held. */
  score: sides(count),
  /** Oldest first. Only the bout on the mat holds anything. */
  held: z.array(Held),
  stalls: sides(count),
  riding: Riding,
  /** Null until an operator confirms one. */
  result: Result.nullable(),
});
export type Bout = z.infer<typeof Bout>;

export const EMPTY_BOUT: Bout = {
  away: null,
  home: null,
  started: false,
  score: { away: 0, home: 0 },
  held: [],
  stalls: { away: 0, home: 0 },
  riding: { ms: { away: 0, home: 0 }, top: null, mark: null },
  result: null,
};

/** The dual's phase: the lineup card before the first bout, then live, then final. */
export const Phase = z.enum(['pregame', 'live', 'final']);
export type Phase = z.infer<typeof Phase>;

export const ScoringMode = z.enum(['direct', 'call']);
export type ScoringMode = z.infer<typeof ScoringMode>;

/** `holdMs` is kept in direct mode too, so switching back to call restores the operator's hold. */
export const Scoring = z.object({ mode: ScoringMode, holdMs: z.number().int().min(1000).max(60_000) });
export type Scoring = z.infer<typeof Scoring>;

/** A gain that went on air: by call, by a release with no call, or straight away in direct mode. */
export const Aired = z.object({ weight: Weight, side: Side, points: z.number().int().positive(), call: Call.nullable(), at: z.number() });
export type Aired = z.infer<typeof Aired>;

export const FIELD_GROUPS = ['clock', 'score', 'riding'] as const;
export const FieldGroup = z.enum(FIELD_GROUPS);
export type FieldGroup = z.infer<typeof FieldGroup>;

export const WrestlingLive = z.object({
  sport: z.literal('wrestling'),
  gameId: GameId,
  phase: Phase,
  startWeight: Weight,
  /** The bout on the mat; null before the first. */
  current: Weight.nullable(),
  bouts: z.record(Weight, Bout),
  period: Period,
  clock: Clock,
  redSide: Side,
  scoring: Scoring,
  /** Team points taken off each side for unsportsmanlike conduct and the like. */
  deductions: sides(count),
  /** The newest gain that aired by a command. One that aired because its hold ran out is read from `held` until a later command banks it here. */
  lastAired: Aired.nullable(),
  /** One writer per group, as in basketball: AllSport for the clock and score, the operator for riding unless a feed sends it. */
  authority: z.object({ clock: SourceId, score: SourceId, riding: SourceId }),
});
export type WrestlingLive = z.infer<typeof WrestlingLive>;

export const WrestlingCommand = z.discriminatedUnion('type', [
  /** The scoreboard's score for the bout on the mat. It reaches air through the scoring mode. */
  z.object({ type: z.literal('score'), side: Side, value: count }),
  z.object({ type: z.literal('clock'), action: z.enum(['start', 'stop']) }),
  z.object({ type: z.literal('clockSet'), remainingMs: count, running: z.boolean().optional() }),
  z.object({ type: z.literal('period'), period: Period }),
  /** Takes the bug from up next to the bout on the mat, or with false back to up next. */
  z.object({ type: z.literal('started'), started: z.boolean() }),
  /** Who is on top for riding time, or null for neutral. */
  z.object({ type: z.literal('top'), side: Side.nullable() }),
  /** Each side's banked riding time on the bout on the mat, to correct it. */
  z.object({ type: z.literal('riding'), ms: sides(count) }),
  /** Airs the held change of `side` made at `at`, with the move that scored it or none. */
  z.object({ type: z.literal('release'), side: Side, at: z.number(), call: Call.nullable() }),
  z.object({ type: z.literal('stalls'), side: Side, count: z.number().int().min(0).max(5) }),
  z.object({ type: z.literal('lineup'), weight: Weight, side: Side, player: PlayerId.nullable() }),
  z.object({ type: z.literal('startWeight'), weight: Weight }),
  /** Puts a bout on the mat. The clock and period are left to the clock's writer; `PERIOD_MS[1]` is a new bout's clock. */
  z.object({ type: z.literal('current'), weight: Weight.nullable() }),
  z.object({ type: z.literal('redSide'), side: Side }),
  /** Switching to direct airs everything held. */
  z.object({ type: z.literal('scoringMode'), mode: ScoringMode }),
  z.object({ type: z.literal('holdTime'), holdMs: Scoring.shape.holdMs }),
  /** Confirms a bout's result, or with null undoes it. */
  z.object({ type: z.literal('result'), weight: Weight, result: Result.nullable() }),
  z.object({ type: z.literal('deduction'), side: Side, points: count }),
  z.object({ type: z.literal('phase'), phase: Phase }),
  /** With `from`, the group moves only while `from` holds it. */
  z.object({ type: z.literal('authority'), group: FieldGroup, source: SourceId, from: SourceId.optional() }),
]);
export type WrestlingCommand = z.infer<typeof WrestlingCommand>;

/** The field group each command writes. Naming a move, the lineup and results are the operator's alone. */
const COMMAND_GROUP: Record<WrestlingCommand['type'], FieldGroup | 'operator'> = {
  score: 'score',
  clock: 'clock',
  clockSet: 'clock',
  period: 'clock',
  started: 'operator',
  top: 'riding',
  riding: 'riding',
  release: 'operator',
  stalls: 'operator',
  lineup: 'operator',
  startWeight: 'operator',
  current: 'operator',
  redSide: 'operator',
  scoringMode: 'operator',
  holdTime: 'operator',
  result: 'operator',
  deduction: 'operator',
  phase: 'operator',
  authority: 'operator',
};

/** Commands that move the clock or riding: riding time is banked before them and marked again after. */
const MOVES_RIDING: ReadonlySet<WrestlingCommand['type']> = new Set(['clock', 'clockSet', 'period', 'top', 'riding', 'current', 'result']);

const withBout = (live: WrestlingLive, weight: Weight, change: (bout: Bout) => Bout): WrestlingLive => ({
  ...live,
  bouts: { ...live.bouts, [weight]: change(live.bouts[weight]) },
});

/** Banks the current top's run so far, as of `now`, and marks the clock there. */
function bankRiding(live: WrestlingLive, now: EpochMs): WrestlingLive {
  if (live.current === null) return live;
  const { riding } = live.bouts[live.current];
  if (riding.top === null) return live;
  const remaining = remainingAt(live.clock, now);
  const run = Math.max(0, (riding.mark ?? remaining) - remaining);
  const ms = { ...riding.ms, [riding.top]: riding.ms[riding.top] + run };
  return withBout(live, live.current, (bout) => ({ ...bout, riding: { ...riding, ms, mark: remaining } }));
}

/** Marks the clock for whoever is on top now, after a command moved the clock or the top. */
function markRiding(live: WrestlingLive, now: EpochMs): WrestlingLive {
  if (live.current === null) return live;
  const { riding } = live.bouts[live.current];
  const mark = riding.top === null ? null : remainingAt(live.clock, now);
  return riding.mark === mark ? live : withBout(live, live.current, (bout) => ({ ...bout, riding: { ...riding, mark } }));
}

const expiry = (live: Pick<WrestlingLive, 'scoring'>, held: Held): EpochMs => held.at + live.scoring.holdMs;

/** Moves the held changes whose hold ran out by `now` off the list, banking the newest in `lastAired`: they are already on air. */
function bankExpired(live: WrestlingLive, now: EpochMs): WrestlingLive {
  if (live.current === null) return live;
  const bout = live.bouts[live.current];
  const expired = bout.held.filter((held) => expiry(live, held) <= now);
  if (!expired.length) return live;
  const newest = expired.reduce((a, b) => (expiry(live, b) >= expiry(live, a) ? b : a));
  const aired: Aired = { weight: live.current, side: newest.side, points: newest.points, call: null, at: expiry(live, newest) };
  const lastAired = live.lastAired && live.lastAired.at > aired.at ? live.lastAired : aired;
  return { ...withBout(live, live.current, (each) => ({ ...each, held: each.held.filter((held) => !expired.includes(held)) })), lastAired };
}

/** Airs everything the bout on the mat holds, as switching to direct or leaving the bout does. */
function airAll(live: WrestlingLive, now: EpochMs): WrestlingLive {
  if (live.current === null) return live;
  const { held } = live.bouts[live.current];
  const newest = held.at(-1);
  if (!newest) return live;
  const points = held.filter((each) => each.side === newest.side).reduce((sum, each) => sum + each.points, 0);
  return {
    ...withBout(live, live.current, (bout) => ({ ...bout, held: [] })),
    lastAired: { weight: live.current, side: newest.side, points, call: null, at: now },
  };
}

export function applyWrestling(
  live: WrestlingLive,
  command: WrestlingCommand,
  context: { readonly source: SourceId; readonly now: EpochMs },
): ApplyResult<WrestlingLive, FieldGroup> {
  const group = COMMAND_GROUP[command.type];
  const allowed = group === 'operator' ? context.source === OPERATOR : live.authority[group] === context.source;
  if (!allowed) return { ok: false, reason: 'not-authority', group };
  const { now } = context;
  const before = bankExpired(live, now);
  if (!MOVES_RIDING.has(command.type)) return { ok: true, live: nextLive(before, command, now) };
  return { ok: true, live: markRiding(nextLive(bankRiding(before, now), command, now), now) };
}

function nextLive(live: WrestlingLive, command: WrestlingCommand, now: EpochMs): WrestlingLive {
  const current = live.current;
  const onMat = current === null ? null : live.bouts[current];
  switch (command.type) {
    case 'score': {
      // A finished bout's score is its result's; the scoreboard resetting for the next bout must not move it.
      if (current === null || !onMat || onMat.result) return live;
      const { side, value } = command;
      const was = onMat.score[side];
      if (value === was) return live;
      const score = { ...onMat.score, [side]: value };
      if (value < was) {
        // A correction airs at once and drops what this side held.
        return withBout(live, current, (bout) => ({ ...bout, score, held: bout.held.filter((held) => held.side !== side) }));
      }
      const points = value - was;
      if (live.scoring.mode === 'direct') {
        return { ...withBout(live, current, (bout) => ({ ...bout, score })), lastAired: { weight: current, side, points, call: null, at: now } };
      }
      const same = onMat.held.find((held) => held.side === side && held.at === now);
      const held = same
        ? onMat.held.map((each) => (each === same ? { ...each, points: each.points + points } : each))
        : [...onMat.held, { side, points, at: now }];
      return withBout(live, current, (bout) => ({ ...bout, score, held }));
    }
    case 'release': {
      if (current === null || !onMat) return live;
      const held = onMat.held.find((each) => each.side === command.side && each.at === command.at);
      if (!held) return live;
      return {
        ...withBout(live, current, (bout) => ({ ...bout, held: bout.held.filter((each) => each !== held) })),
        lastAired: { weight: current, side: held.side, points: held.points, call: command.call, at: now },
      };
    }
    case 'clock':
      return { ...live, clock: command.action === 'start' ? startClock(live.clock, now) : stopClock(live.clock, now) };
    case 'clockSet':
      return { ...live, clock: setClock(command.remainingMs, command.running ?? live.clock.running, now) };
    case 'started':
      if (current === null) return live;
      return withBout(live, current, (bout) => ({ ...bout, started: command.started }));
    case 'period':
      return { ...live, period: command.period };
    case 'top':
      if (current === null) return live;
      return withBout(live, current, (bout) => ({ ...bout, riding: { ...bout.riding, top: command.side } }));
    case 'riding':
      if (current === null) return live;
      return withBout(live, current, (bout) => ({ ...bout, riding: { ...bout.riding, ms: command.ms } }));
    case 'stalls':
      if (current === null) return live;
      return withBout(live, current, (bout) => ({ ...bout, stalls: { ...bout.stalls, [command.side]: command.count } }));
    case 'lineup':
      return withBout(live, command.weight, (bout) => ({ ...bout, [command.side]: command.player }));
    case 'startWeight':
      return { ...live, startWeight: command.weight };
    case 'current': {
      if (command.weight === current) return live;
      // Leaving a bout airs what it held and takes whoever was on top off it.
      const left = current === null ? live : withBout(airAll(live, now), current, (bout) => ({ ...bout, riding: { ...bout.riding, top: null, mark: null } }));
      return { ...left, current: command.weight };
    }
    case 'redSide':
      return { ...live, redSide: command.side };
    case 'scoringMode':
      if (command.mode === live.scoring.mode) return live;
      return { ...(command.mode === 'direct' ? airAll(live, now) : live), scoring: { ...live.scoring, mode: command.mode } };
    case 'holdTime':
      return { ...live, scoring: { ...live.scoring, holdMs: command.holdMs } };
    case 'result': {
      const { weight, result } = command;
      // A result ends the bout: what it held airs, and nobody rides any longer.
      const ended = result && weight === current ? airAll(live, now) : live;
      return withBout(ended, weight, (bout) => ({ ...bout, result, ...(result && { riding: { ...bout.riding, top: null, mark: null } }) }));
    }
    case 'deduction':
      return { ...live, deductions: { ...live.deductions, [command.side]: command.points } };
    case 'phase':
      return { ...live, phase: command.phase };
    case 'authority':
      if (command.from !== undefined && live.authority[command.group] !== command.from) return live;
      return { ...live, authority: { ...live.authority, [command.group]: command.source } };
    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}

export const DEFAULT_HOLD_MS = 5000;

export const initialWrestling = (gameId: GameId, _program: WrestlingProgram): WrestlingLive => ({
  sport: 'wrestling',
  gameId,
  phase: 'pregame',
  startWeight: '125',
  current: null,
  bouts: Object.fromEntries(WEIGHTS.map((weight) => [weight, EMPTY_BOUT])) as Record<Weight, Bout>,
  period: 1,
  clock: { running: false, remainingMs: PERIOD_MS[1] },
  redSide: 'away',
  scoring: { mode: 'call', holdMs: DEFAULT_HOLD_MS },
  deductions: { away: 0, home: 0 },
  lastAired: null,
  authority: { clock: OPERATOR, score: OPERATOR, riding: OPERATOR },
});

// Derived reads. Each takes `now`, because a hold runs out and riding time grows with no command.

/** The held changes of the bout on the mat still off air at `now`, oldest first. */
export const heldAt = (live: WrestlingLive, now: EpochMs): Held[] =>
  live.current === null ? [] : live.bouts[live.current].held.filter((held) => expiry(live, held) > now);

/** When a held change airs by itself if nobody calls it. */
export const heldExpiresAt = expiry;

/** The score on air for a bout: the scoreboard's less what is still held. */
export const airedScore = (live: WrestlingLive, weight: Weight, now: EpochMs): Sides<number> => {
  const { score } = live.bouts[weight];
  if (weight !== live.current) return score;
  const held = heldAt(live, now);
  const off = (side: Side) => held.reduce((sum, each) => (each.side === side ? sum + each.points : sum), 0);
  return { away: score.away - off('away'), home: score.home - off('home') };
};

/** The newest gain on air as of `now`, whether a command aired it or its hold ran out. */
export const lastAiredAt = (live: WrestlingLive, now: EpochMs): Aired | null => {
  let newest = live.lastAired;
  if (live.current === null) return newest;
  for (const held of live.bouts[live.current].held) {
    const at = expiry(live, held);
    if (at <= now && (!newest || at > newest.at)) newest = { weight: live.current, side: held.side, points: held.points, call: null, at };
  }
  return newest;
};

/** How long a gain shows on the bug: a call with its points (`TAKEDOWN +3`), or a brighter row for a gain with none. */
export const AIRED_DISPLAY_MS = { call: 2200, plain: 1200 } as const;

const displayMs = (aired: Aired) => (aired.call ? AIRED_DISPLAY_MS.call : AIRED_DISPLAY_MS.plain);

/** The gain the bug shows at `now`, or null once its moment has passed. */
export const showingAired = (live: WrestlingLive, now: EpochMs): Aired | null => {
  const aired = lastAiredAt(live, now);
  return aired && now < aired.at + displayMs(aired) ? aired : null;
};

/** `TAKEDOWN +3` in natural case: `Takedown +3`; `Riding Time +1` reads as the bug's `RT +1`. */
export const airedLabel = (aired: Aired): string | null => (aired.call ? `${CALLS[aired.call].label} +${aired.points}` : null);

/** Riding time for a bout at `now`: who leads and by how much. Null leader when it is level. */
export const ridingAt = (live: WrestlingLive, weight: Weight, now: EpochMs): { readonly leader: Side | null; readonly ms: number } => {
  const { riding } = live.bouts[weight];
  const ms = { ...riding.ms };
  if (weight === live.current && riding.top !== null) {
    const remaining = remainingAt(live.clock, now);
    ms[riding.top] += Math.max(0, (riding.mark ?? remaining) - remaining);
  }
  const net = ms.away - ms.home;
  return { leader: net > 0 ? 'away' : net < 0 ? 'home' : null, ms: Math.abs(net) };
};

/** Riding time earns its point from a minute's advantage. */
export const RIDING_POINT_MS = 60_000;

/** The side whose riding-time advantage has earned its point at `now`, or null. */
export const ridingPointAt = (live: WrestlingLive, weight: Weight, now: EpochMs): Side | null => {
  const { leader, ms } = ridingAt(live, weight, now);
  return ms >= RIDING_POINT_MS ? leader : null;
};

/** Regulation time left in the bout on the mat at `now`: the clock and the regulation periods after it. None in overtime. */
const regulationLeftMs = (live: WrestlingLive, now: EpochMs): number => {
  const period = live.period;
  if (typeof period !== 'number') return 0;
  const later = PERIODS.filter((each): each is 1 | 2 | 3 => typeof each === 'number' && each > period).reduce((sum, each) => sum + PERIOD_MS[each], 0);
  return remainingAt(live.clock, now) + later;
};

/**
 * The side whose riding-time point can no longer be lost at `now`: its advantage would still be a minute if the
 * other wrestler rode every second of regulation that is left. A bout not on the mat has none left.
 */
export const ridingSecuredAt = (live: WrestlingLive, weight: Weight, now: EpochMs): Side | null => {
  const { leader, ms } = ridingAt(live, weight, now);
  if (leader === null) return null;
  const left = weight === live.current ? regulationLeftMs(live, now) : 0;
  return ms - left >= RIDING_POINT_MS ? leader : null;
};

/** Match time wrestled in the bout on the mat at `now`, across periods: the time a fall is recorded at. */
export const boutElapsedMs = (live: WrestlingLive, now: EpochMs): number => {
  const index = PERIODS.indexOf(live.period);
  const before = PERIODS.slice(0, index).reduce((sum, period) => sum + PERIOD_MS[period], 0);
  return before + Math.max(0, PERIOD_MS[live.period] - remainingAt(live.clock, now));
};

/** The result the aired score proposes for a bout, which only an operator's `result` confirms. Null while it is level. */
export const proposeResult = (live: WrestlingLive, weight: Weight, now: EpochMs): Result | null => {
  const score = airedScore(live, weight, now);
  if (score.away === score.home) return null;
  return { type: 'decision', winner: score.away > score.home ? 'away' : 'home', score };
};

/** The dual score: team points from confirmed results, less deductions. */
export const dualScore = (live: Pick<WrestlingLive, 'bouts' | 'deductions'>): Sides<number> => {
  const points = { away: 0, home: 0 };
  for (const weight of WEIGHTS) {
    const { result } = live.bouts[weight];
    if (result) points[result.winner] += teamPoints(result);
  }
  return { away: points.away - live.deductions.away, home: points.home - live.deductions.home };
};

/** Where the bout on the mat stands: up next before it starts, then live, then final once a result is confirmed. */
export type BoutStage = 'upNext' | 'live' | 'final';
export const boutStage = (bout: Bout): BoutStage => (bout.result ? 'final' : bout.started ? 'live' : 'upNext');

/** The last bout before the one on the mat that has a result, in bout order. */
const lastDecided = (live: WrestlingLive): Weight | null => {
  const order = boutOrder(live.startWeight);
  const upTo = live.current === null ? 0 : order.indexOf(live.current) + 1;
  return order.slice(0, upTo).findLast((weight) => live.bouts[weight].result) ?? null;
};

/** The Score to Break's one-line status: `After 149`, `157 2nd`, `Starts at 133`, `Final`. Natural case. */
export const statusLine = (live: WrestlingLive): string => {
  if (live.phase === 'final') return 'Final';
  const current = live.current;
  if (current !== null && boutStage(live.bouts[current]) === 'live') return `${current} ${periodLabel(live.period)}`;
  const after = lastDecided(live);
  return after ? `After ${after}` : `Starts at ${current ?? live.startWeight}`;
};

/**
 * The earliest moment after `now` at which anything derived from `live` changes on its own:
 * the clock's next second, a hold running out, a gain's moment on the bug ending, or the
 * next second of riding time. The server sleeps until then, so a held change airs on time
 * with no timer of its own, after a restart too.
 */
export const nextChange = (live: WrestlingLive, now: EpochMs): EpochMs | null => {
  const times: EpochMs[] = [];
  const remaining = remainingAt(live.clock, now);
  const clockEnd = expiresAt(live.clock);
  if (live.clock.running && remaining > 0) times.push(remaining < 1000 ? now + remaining : now + (remaining % 1000) + 1);
  if (live.lastAired) times.push(live.lastAired.at + displayMs(live.lastAired));
  if (live.current !== null) {
    const bout = live.bouts[live.current];
    for (const held of bout.held) times.push(expiry(live, held), expiry(live, held) + AIRED_DISPLAY_MS.plain);
    if (bout.riding.top !== null && live.clock.running && remaining > 0) {
      const { leader, ms } = ridingAt(live, live.current, now);
      const growing = leader === null || leader === bout.riding.top;
      const next = now + (growing ? 1000 - (ms % 1000) : (ms % 1000) + 1);
      times.push(clockEnd === null ? next : Math.min(next, clockEnd));
    }
  }
  const later = times.filter((time) => time > now);
  return later.length ? Math.min(...later) : null;
};

// Reads the graphics share. Each is a wrestling rule a bind would otherwise restate.

/** The bout the bug shows: the one on the mat, or before the first, the start weight's, up next. */
export const bugWeight = (live: Pick<WrestlingLive, 'startWeight' | 'current'>): Weight => live.current ?? boutOrder(live.startWeight)[0]!;

/**
 * The dual score around one bout: from the results of the bouts wrestled before it, or
 * through it, in bout order. A later bout's result does not count, so a result shown late
 * still shows the score it made. Deductions count throughout, as nothing records when they came.
 */
export const dualScoreAround = (live: Pick<WrestlingLive, 'bouts' | 'deductions' | 'startWeight'>, weight: Weight, when: 'before' | 'after'): Sides<number> => {
  const order = boutOrder(live.startWeight);
  const counted = new Set(order.slice(0, order.indexOf(weight) + (when === 'after' ? 1 : 0)));
  return dualScore({ deductions: live.deductions, bouts: Object.fromEntries(WEIGHTS.map((each) => [each, counted.has(each) ? live.bouts[each] : EMPTY_BOUT])) as Record<Weight, Bout> });
};

/** The label beside a count of one. */
const ONE_OF = { falls: 'Fall', techFalls: 'Tech Fall', majors: 'Major' } as const satisfies Record<Exclude<WrestlerSeasonStatKey, 'record'>, string>;

/** A wrestler's season line in parts, most important first: `13-2`, `4 Falls`, `1 Tech Fall`, `3 Majors`. A record needs no label. */
export const seasonLine = (stats: WrestlingPlayerSeasonStats): string[] =>
  relevantStats(WRESTLER_SEASON_STATS, stats).map((key) => {
    const stat = WRESTLER_SEASON_STATS[key];
    if (key === 'record') return stat.value(stats);
    return `${stat.value(stats)} ${stats[key] === 1 ? ONE_OF[key] : stat.label}`;
  });
