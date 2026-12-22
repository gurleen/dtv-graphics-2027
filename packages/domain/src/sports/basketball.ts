/**
 * Everything basketball-specific: stat lines, season stats, live game state, the commands
 * that change it, and the formatting broadcast text needs. Pure; no IO.
 *
 * Commands set absolute values (`score home 74`), never deltas, so a feed that resends
 * or two operators who press +2 for the same basket converge on the same state.
 */

import { z } from 'zod';
import { GameId, PlayerId, SourceId } from '../ids';
import { type EpochMs, Side, type Sides, sides } from '../primitives';
import type { ProgramOf } from '../programs';
import { type ApplyResult, Clock, expiresAt, OPERATOR, remainingAt, setClock, startClock, stopClock, type StatDef } from './shared';

export { type ApplyResult, Clock, OPERATOR, relevantStats, remainingAt } from './shared';

type BasketballProgram = ProgramOf<'basketball'>;

const count = z.number().int().nonnegative();

export const StatLine = z.object({
  min: count.default(0),
  pts: count.default(0),
  fgm: count.default(0),
  fga: count.default(0),
  tpm: count.default(0),
  tpa: count.default(0),
  ftm: count.default(0),
  fta: count.default(0),
  reb: count.default(0),
  ast: count.default(0),
  stl: count.default(0),
  blk: count.default(0),
  to: count.default(0),
  pf: count.default(0),
});
export type StatLine = z.infer<typeof StatLine>;

/** The counts a command changes. Built without defaults: zod's `.partial()` would fill the rest with 0. */
export const StatLinePatch = z.partialRecord(StatLine.keyof(), count);
export type StatLinePatch = z.infer<typeof StatLinePatch>;

const EMPTY_LINE: StatLine = StatLine.parse({});

export const BasketballPlayerSeasonStats = z.object({
  sport: z.literal('basketball'),
  gp: count.default(0),
  totals: StatLine.default(EMPTY_LINE),
});
export type BasketballPlayerSeasonStats = z.infer<typeof BasketballPlayerSeasonStats>;

export const BasketballTeamSeasonStats = z.object({
  sport: z.literal('basketball'),
  gp: count.default(0),
  totals: StatLine.default(EMPTY_LINE),
  opponentPts: count.default(0),
});
export type BasketballTeamSeasonStats = z.infer<typeof BasketballTeamSeasonStats>;

/** The shot clock as of `now`, frozen at the instant the game clock expired. */
const shotAt = (live: Pick<BasketballLive, 'clock'>, now: EpochMs): EpochMs => Math.min(now, expiresAt(live.clock) ?? now);

/** The shot clock's remaining time as displayed: it stops when the game clock does, and shows nothing between periods. */
export const shotClockAt = (live: BasketballLive, now: EpochMs): number | null =>
  live.shotClock && (live.phase === 'pregame' || live.phase === 'live') ? remainingAt(live.shotClock, shotAt(live, now)) : null;

/** `13:59` from a minute up, `4.3` below it. */
export const formatGameClock = (remainingMs: number): string => {
  if (remainingMs >= 60_000) {
    const seconds = Math.floor(remainingMs / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
  const tenths = Math.floor(remainingMs / 100);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
};

/** Whole seconds, rounded up, so the display reads 1 until the clock expires. */
export const formatShotClock = (remainingMs: number): string => String(Math.ceil(remainingMs / 1000));

export type ClockDisplay = 'game' | 'shot';

/**
 * The first moment after `now` at which a running clock's displayed text changes, or
 * null if it never will. The server sleeps until the earliest of these across live
 * games, so a clock re-projects on its boundary instead of on a polling interval.
 */
export const nextDisplayChange = (clock: Clock, now: EpochMs, display: ClockDisplay): EpochMs | null => {
  if (!clock.running) return null;
  const remaining = remainingAt(clock, now);
  if (remaining <= 0) return null;
  if (display === 'shot') return now + ((remaining - 1) % 1000) + 1;
  const unit = remaining >= 60_000 ? 1000 : 100;
  // Under a tenth the text already reads 00.0; what changes next is the status line at zero.
  if (remaining < unit) return now + remaining;
  return now + (remaining % unit) + 1;
};

/** When the displayed shot clock next changes; null once it is hidden or frozen by the game clock's expiry. */
export const nextShotClockChange = (live: BasketballLive, now: EpochMs): EpochMs | null => {
  if (!live.shotClock || shotClockAt(live, now) === null) return null;
  const change = nextDisplayChange(live.shotClock, now, 'shot');
  const expiry = expiresAt(live.clock);
  return change !== null && (expiry === null || change <= expiry) ? change : null;
};

export const FIELD_GROUPS = ['clock', 'score', 'stats'] as const;
export const FieldGroup = z.enum(FIELD_GROUPS);
export type FieldGroup = z.infer<typeof FieldGroup>;

/** `start` is a period before its tip and `end` one whose clock has run out; halftime is the break at the midpoint. */
export const Phase = z.enum(['pregame', 'start', 'live', 'end', 'halftime', 'final']);
export type Phase = z.infer<typeof Phase>;

/** A field goal or free throw attempt from a feed's play by play, the run of play that insights read. */
export const Shot = z.object({
  period: z.number().int().min(1),
  /** The game clock at the attempt. */
  remainingMs: count,
  side: Side,
  /** 1 for a free throw, 2 or 3 for a field goal. */
  value: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  made: z.boolean(),
});
export type Shot = z.infer<typeof Shot>;

/** Where a team's points came from, as a stats feed counts them. A basket can count under more than one. */
export const PointsFrom = z.object({ paint: count, turnovers: count, secondChance: count, fastBreak: count, bench: count });
export type PointsFrom = z.infer<typeof PointsFrom>;

/** Where the game stands: a phase and its period. */
export const Stage = z.object({ period: z.number().int().min(1), phase: Phase });
export type Stage = z.infer<typeof Stage>;

export const BasketballLive = z.object({
  sport: z.literal('basketball'),
  gameId: GameId,
  phase: Phase,
  /** 1-based. Past the program's regulation periods it is overtime. */
  period: z.number().int().min(1),
  clock: Clock,
  /** Null blanks the shot clock. */
  shotClock: Clock.nullable(),
  score: sides(count),
  timeouts: sides(count),
  bonus: sides(z.boolean()),
  possession: Side.nullable(),
  starters: sides(z.array(PlayerId).max(5)),
  /** Each side's five on the floor; empty while no one has said who they are. A game stored before it existed reads as empty. */
  onCourt: sides(z.array(PlayerId).max(5)).default({ away: [], home: [] }),
  team: sides(StatLine),
  /** Null until a feed counts them. A game stored before it existed reads as null. */
  pointsFrom: sides(PointsFrom.nullable()).default({ away: null, home: null }),
  players: z.record(PlayerId, StatLine),
  /** Every attempt in the game's order. Empty without a play-by-play feed; a game stored before it existed reads as empty. */
  shots: z.array(Shot).default([]),
  /** The officials' names as the stats feed has them; empty until it does. The show's own `officials` win over these. */
  officials: z.array(z.string().min(1)).default([]),
  /**
   * The period and phase the clock's writer gave, set aside while the operator overrides them: `period` and `phase`
   * then hold the operator's choice, and the writer's later writes land here until the override is cleared.
   */
  overridden: Stage.nullable().default(null),
  /**
   * Which source may write each field group. One writer per group, so a feed and an
   * operator never fight over the score; the operator takes a group back with `authority`.
   */
  authority: z.object({ clock: SourceId, score: SourceId, stats: SourceId }),
});
export type BasketballLive = z.infer<typeof BasketballLive>;

export const BasketballCommand = z.discriminatedUnion('type', [
  z.object({ type: z.literal('score'), side: Side, value: count }),
  z.object({ type: z.literal('clock'), action: z.enum(['start', 'stop']) }),
  z.object({ type: z.literal('clockSet'), remainingMs: count, running: z.boolean().optional() }),
  z.object({ type: z.literal('shotClock'), remainingMs: count.nullable(), running: z.boolean().optional() }),
  z.object({ type: z.literal('period'), period: z.number().int().min(1) }),
  z.object({ type: z.literal('phase'), phase: Phase }),
  /** The operator's period and phase over the clock writer's, whoever holds the clock; null clears it. */
  z.object({ type: z.literal('stageOverride'), stage: Stage.nullable() }),
  z.object({ type: z.literal('timeouts'), side: Side, remaining: count }),
  z.object({ type: z.literal('bonus'), side: Side, value: z.boolean() }),
  z.object({ type: z.literal('possession'), side: Side.nullable() }),
  z.object({ type: z.literal('starters'), side: Side, players: z.array(PlayerId).length(5) }),
  /** All five, so a substitution is never half made on air; an empty list says they are not known. */
  z.object({ type: z.literal('onCourt'), side: Side, players: z.union([z.array(PlayerId).length(5), z.array(PlayerId).length(0)]) }),
  z.object({ type: z.literal('teamLine'), side: Side, line: StatLinePatch }),
  z.object({ type: z.literal('pointsFrom'), side: Side, points: PointsFrom }),
  z.object({ type: z.literal('playerLine'), player: PlayerId, line: StatLinePatch }),
  z.object({ type: z.literal('shots'), shots: z.array(Shot) }),
  z.object({ type: z.literal('officials'), names: z.array(z.string().min(1)) }),
  /** With `from`, the group moves only while `from` holds it: a feed hands back what it still writes, never what another feed took. */
  z.object({ type: z.literal('authority'), group: FieldGroup, source: SourceId, from: SourceId.optional() }),
]);
export type BasketballCommand = z.infer<typeof BasketballCommand>;

/** The field group each command writes. Handing a group over is the operator's alone. */
const COMMAND_GROUP: Record<BasketballCommand['type'], FieldGroup | 'operator'> = {
  score: 'score',
  possession: 'score',
  clock: 'clock',
  clockSet: 'clock',
  shotClock: 'clock',
  period: 'clock',
  phase: 'clock',
  stageOverride: 'operator',
  /** StatCrew's, worked out from its play by play: the scoreboard's timeouts and bonus lights are not trusted. */
  timeouts: 'stats',
  bonus: 'stats',
  starters: 'stats',
  onCourt: 'stats',
  teamLine: 'stats',
  pointsFrom: 'stats',
  playerLine: 'stats',
  shots: 'stats',
  officials: 'stats',
  authority: 'operator',
};

export function applyBasketball(
  live: BasketballLive,
  command: BasketballCommand,
  context: { readonly source: SourceId; readonly now: EpochMs },
): ApplyResult<BasketballLive, FieldGroup> {
  const group = COMMAND_GROUP[command.type];
  const allowed = group === 'operator' ? context.source === OPERATOR : live.authority[group] === context.source;
  if (!allowed) return { ok: false, reason: 'not-authority', group };
  return { ok: true, live: nextLive(live, command, context.now) };
}

function nextLive(live: BasketballLive, command: BasketballCommand, now: EpochMs): BasketballLive {
  switch (command.type) {
    case 'score':
      return { ...live, score: { ...live.score, [command.side]: command.value } };
    case 'clock': {
      // The shot clock never runs while the game clock is stopped, so the two move together.
      const move = command.action === 'start' ? startClock : stopClock;
      return { ...live, clock: move(live.clock, now), shotClock: live.shotClock && move(live.shotClock, shotAt(live, now)) };
    }
    case 'clockSet': {
      const clock = setClock(command.remainingMs, command.running ?? live.clock.running, now);
      if (command.running === undefined) return { ...live, clock };
      // With `running` it is also a start or a stop, so the shot clock moves as `clock` moves it.
      const move = command.running ? startClock : stopClock;
      return { ...live, clock, shotClock: live.shotClock && move(live.shotClock, command.running ? now : shotAt(live, now)) };
    }
    case 'shotClock':
      // A reset during play keeps running with the game clock unless the command says otherwise.
      return {
        ...live,
        shotClock: command.remainingMs === null ? null : setClock(command.remainingMs, command.running ?? live.clock.running, now),
      };
    case 'period':
      return live.overridden ? { ...live, overridden: { ...live.overridden, period: command.period } } : { ...live, period: command.period };
    case 'phase':
      return live.overridden ? { ...live, overridden: { ...live.overridden, phase: command.phase } } : { ...live, phase: command.phase };
    case 'stageOverride':
      if (command.stage) return { ...live, ...command.stage, overridden: live.overridden ?? { period: live.period, phase: live.phase } };
      return live.overridden ? { ...live, ...live.overridden, overridden: null } : live;
    case 'timeouts':
      return { ...live, timeouts: { ...live.timeouts, [command.side]: command.remaining } };
    case 'bonus':
      return { ...live, bonus: { ...live.bonus, [command.side]: command.value } };
    case 'possession':
      return { ...live, possession: command.side };
    case 'starters':
      return { ...live, starters: { ...live.starters, [command.side]: command.players } };
    case 'onCourt':
      return { ...live, onCourt: { ...live.onCourt, [command.side]: command.players } };
    case 'teamLine':
      return { ...live, team: { ...live.team, [command.side]: { ...live.team[command.side], ...command.line } } };
    case 'pointsFrom':
      return { ...live, pointsFrom: { ...live.pointsFrom, [command.side]: command.points } };
    case 'playerLine':
      return { ...live, players: { ...live.players, [command.player]: { ...(live.players[command.player] ?? EMPTY_LINE), ...command.line } } };
    case 'shots':
      return { ...live, shots: command.shots };
    case 'officials':
      return { ...live, officials: command.names };
    case 'authority':
      if (command.from !== undefined && live.authority[command.group] !== command.from) return live;
      return { ...live, authority: { ...live.authority, [command.group]: command.source } };
    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}

export const BASKETBALL_FORMAT = {
  mbb: { periods: 2, periodMs: 20 * 60_000, periodName: 'Half' },
  wbb: { periods: 4, periodMs: 10 * 60_000, periodName: 'Qtr' },
} as const satisfies Record<BasketballProgram, { periods: number; periodMs: number; periodName: string }>;

export const initialBasketball = (gameId: GameId, program: BasketballProgram): BasketballLive => ({
  sport: 'basketball',
  gameId,
  phase: 'pregame',
  period: 1,
  clock: { running: false, remainingMs: BASKETBALL_FORMAT[program].periodMs },
  shotClock: null,
  score: { away: 0, home: 0 },
  timeouts: { away: 4, home: 4 },
  bonus: { away: false, home: false },
  possession: null,
  starters: { away: [], home: [] },
  onCourt: { away: [], home: [] },
  team: { away: EMPTY_LINE, home: EMPTY_LINE },
  pointsFrom: { away: null, home: null },
  players: {},
  shots: [],
  officials: [],
  overridden: null,
  authority: { clock: OPERATOR, score: OPERATOR, stats: OPERATOR },
});

// Natural case, like the stored data: the projector applies broadcast capitals once.

/** `1st`, `2nd`, `3rd`, `11th`. */
export const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
};

/** `2nd Half`, `3rd Qtr`, `OT`, `2OT`. */
export const periodLabel = (program: BasketballProgram, period: number): string => {
  const { periods, periodName } = BASKETBALL_FORMAT[program];
  if (period <= periods) return `${ordinal(period)} ${periodName}`;
  const overtime = period - periods;
  return overtime === 1 ? 'OT' : `${overtime}OT`;
};

/** `Start of 2nd Half`, `End of 1st Qtr`, `Halftime`: a phase between periods, or null in play. */
export const breakLabel = (program: BasketballProgram, live: Pick<BasketballLive, 'phase' | 'period'>): string | null => {
  if (live.phase === 'final') return 'Final';
  if (live.phase === 'halftime') return 'Halftime';
  if (live.phase === 'start') return `Start of ${periodLabel(program, live.period)}`;
  if (live.phase === 'end') return `End of ${periodLabel(program, live.period)}`;
  return null;
};

/** The scorebug's period, short to fit it: `2nd Half`, `End 1st`, `End OT`, `Half`, `Final`. */
export const bugPeriod = (program: BasketballProgram, live: Pick<BasketballLive, 'phase' | 'period'>): string => {
  if (live.phase === 'final') return 'Final';
  if (live.phase === 'halftime') return 'Half';
  if (live.phase === 'end') return live.period <= BASKETBALL_FORMAT[program].periods ? `End ${ordinal(live.period)}` : `End ${periodLabel(program, live.period)}`;
  return periodLabel(program, live.period);
};

/** The Score to Break's one-line status: `8:42 2nd Half`, `Halftime`, `End of 1st Half`, `Final`. */
export const statusLine = (program: BasketballProgram, live: BasketballLive, now: EpochMs): string => {
  const between = breakLabel(program, live);
  if (between) return between;
  const remaining = remainingAt(live.clock, now);
  if (remaining === 0) return `End of ${periodLabel(program, live.period)}`;
  return `${formatGameClock(remaining)} ${periodLabel(program, live.period)}`;
};

const POSITION_NAMES: Record<string, string> = { G: 'Guard', F: 'Forward', C: 'Center' };

/** `G/F` becomes `Guard/Forward`. The starting five shows the code; the player lower third the name. */
export const positionName = (code: string): string =>
  code
    .split('/')
    .map((part) => POSITION_NAMES[part.trim().toUpperCase()] ?? part)
    .join('/');

export const avg = (total: number, games: number): string => (games > 0 ? (total / games).toFixed(1) : '0.0');
export const pct = (made: number, attempted: number, digits = 1): string =>
  attempted > 0 ? `${((made / attempted) * 100).toFixed(digits)}%` : '-';

const FOUL_OUT = 5;
/** One foul from fouling out. */
export const inFoulTrouble = (line: StatLine): boolean => line.pf === FOUL_OUT - 1;

const ratio = (made: number, attempted: number) => (attempted > 0 ? made / attempted : 0);

/** `rank` is what two players are compared by, the higher ahead. */
type PlayerStat<T> = StatDef<T> & { readonly rank: (stats: T) => number };

/** The stats a cue can pick for a player's season, by key, most important first. */
export const PLAYER_SEASON_STATS = {
  ppg: { label: 'PPG', value: (s) => avg(s.totals.pts, s.gp), holds: (s) => s.gp > 0 && s.totals.pts > 0, rank: (s) => ratio(s.totals.pts, s.gp) },
  rpg: { label: 'RPG', value: (s) => avg(s.totals.reb, s.gp), holds: (s) => s.gp > 0 && s.totals.reb > 0, rank: (s) => ratio(s.totals.reb, s.gp) },
  apg: { label: 'APG', value: (s) => avg(s.totals.ast, s.gp), holds: (s) => s.gp > 0 && s.totals.ast > 0, rank: (s) => ratio(s.totals.ast, s.gp) },
  bpg: { label: 'BPG', value: (s) => avg(s.totals.blk, s.gp), holds: (s) => s.gp > 0 && s.totals.blk > 0, rank: (s) => ratio(s.totals.blk, s.gp) },
  spg: { label: 'SPG', value: (s) => avg(s.totals.stl, s.gp), holds: (s) => s.gp > 0 && s.totals.stl > 0, rank: (s) => ratio(s.totals.stl, s.gp) },
  fgPct: { label: 'FG%', value: (s) => pct(s.totals.fgm, s.totals.fga), holds: (s) => s.totals.fgm > 0, rank: (s) => ratio(s.totals.fgm, s.totals.fga) },
  tpPct: { label: '3PT%', value: (s) => pct(s.totals.tpm, s.totals.tpa), holds: (s) => s.totals.tpm > 0, rank: (s) => ratio(s.totals.tpm, s.totals.tpa) },
  ftPct: { label: 'FT%', value: (s) => pct(s.totals.ftm, s.totals.fta), holds: (s) => s.totals.ftm > 0, rank: (s) => ratio(s.totals.ftm, s.totals.fta) },
} as const satisfies Record<string, PlayerStat<BasketballPlayerSeasonStats>>;
export type PlayerSeasonStatKey = keyof typeof PLAYER_SEASON_STATS;

/** The stats a cue can pick from tonight's line, most important first. `name` is the label in full. */
export const PLAYER_GAME_STATS = {
  pts: { label: 'PTS', name: 'Points', value: (l) => String(l.pts), holds: (l) => l.pts > 0, rank: (l) => l.pts },
  reb: { label: 'REB', name: 'Rebounds', value: (l) => String(l.reb), holds: (l) => l.reb > 0, rank: (l) => l.reb },
  ast: { label: 'AST', name: 'Assists', value: (l) => String(l.ast), holds: (l) => l.ast > 0, rank: (l) => l.ast },
  blk: { label: 'BLK', name: 'Blocks', value: (l) => String(l.blk), holds: (l) => l.blk > 0, rank: (l) => l.blk },
  stl: { label: 'STL', name: 'Steals', value: (l) => String(l.stl), holds: (l) => l.stl > 0, rank: (l) => l.stl },
  threes: { label: '3PT', name: '3-pointers', value: (l) => `${l.tpm}-${l.tpa}`, holds: (l) => l.tpm > 0, rank: (l) => l.tpm },
  fg: { label: 'FG', name: 'Field goals', value: (l) => `${l.fgm}-${l.fga}`, holds: (l) => l.fgm > 0, rank: (l) => l.fgm },
  ft: { label: 'FT', name: 'Free throws', value: (l) => `${l.ftm}-${l.fta}`, holds: (l) => l.ftm > 0, rank: (l) => l.ftm },
} as const satisfies Record<string, PlayerStat<StatLine> & { readonly name: string }>;
export type PlayerGameStatKey = keyof typeof PLAYER_GAME_STATS;

/** A team's figure for a stat: a count, or makes of attempts. */
export type TeamFigure = number | { readonly made: number; readonly attempted: number };

interface TeamStat {
  readonly label: string;
  readonly name: string;
  /** The team with fewer is ahead. */
  readonly fewer?: true;
  /** Null until a feed counts it. */
  readonly figure: (live: BasketballLive, side: Side) => TeamFigure | null;
}

const ofLine = (figure: (line: StatLine) => TeamFigure) => (live: BasketballLive, side: Side) => figure(live.team[side]);
const ofPoints = (from: keyof PointsFrom) => (live: BasketballLive, side: Side) => live.pointsFrom[side]?.[from] ?? null;

/** The stats two teams are compared by tonight, most important first. */
export const TEAM_GAME_STATS = {
  fg: { label: 'FG', name: 'Field goals', figure: ofLine((l) => ({ made: l.fgm, attempted: l.fga })) },
  threes: { label: '3PT', name: '3-pointers', figure: ofLine((l) => ({ made: l.tpm, attempted: l.tpa })) },
  ft: { label: 'FT', name: 'Free throws', figure: ofLine((l) => ({ made: l.ftm, attempted: l.fta })) },
  reb: { label: 'REB', name: 'Rebounds', figure: ofLine((l) => l.reb) },
  ast: { label: 'AST', name: 'Assists', figure: ofLine((l) => l.ast) },
  to: { label: 'TO', name: 'Turnovers', fewer: true, figure: ofLine((l) => l.to) },
  stl: { label: 'STL', name: 'Steals', figure: ofLine((l) => l.stl) },
  blk: { label: 'BLK', name: 'Blocks', figure: ofLine((l) => l.blk) },
  pf: { label: 'PF', name: 'Fouls', fewer: true, figure: ofLine((l) => l.pf) },
  paint: { label: 'PAINT', name: 'Points in the paint', figure: ofPoints('paint') },
  offTurnovers: { label: 'OFF TO', name: 'Points off turnovers', figure: ofPoints('turnovers') },
  secondChance: { label: '2ND CH', name: 'Second-chance points', figure: ofPoints('secondChance') },
  fastBreak: { label: 'FAST BRK', name: 'Fast-break points', figure: ofPoints('fastBreak') },
  bench: { label: 'BENCH', name: 'Bench points', figure: ofPoints('bench') },
} as const satisfies Record<string, TeamStat>;
export type TeamGameStatKey = keyof typeof TEAM_GAME_STATS;

/** `17`, or `12-28` for makes of attempts. */
export const figureText = (figure: TeamFigure): string => (typeof figure === 'number' ? String(figure) : `${figure.made}-${figure.attempted}`);

/**
 * The side ahead on a stat, or null when they are level or one has nothing to compare. Shooting goes by whole
 * percentages, so two teams that both show 43% are level.
 */
export const aheadOn = (live: BasketballLive, stat: TeamGameStatKey): Side | null => {
  const { figure, fewer }: TeamStat = TEAM_GAME_STATS[stat];
  const worth = (side: Side) => {
    const own = figure(live, side);
    if (own === null || typeof own === 'number') return own;
    return own.attempted > 0 ? Math.round((own.made / own.attempted) * 100) : null;
  };
  const [away, home] = [worth('away'), worth('home')];
  if (away === null || home === null || away === home) return null;
  return away > home !== (fewer ?? false) ? 'away' : 'home';
};

// Insights: what the run of play says about one team, from `shots` and the game clock.

const OVERTIME_MS = 5 * 60_000;

/** Game time played from the tip to `remainingMs` on the clock in `period`. */
export const playedMs = (program: BasketballProgram, period: number, remainingMs: number): number => {
  const { periods, periodMs } = BASKETBALL_FORMAT[program];
  const length = (at: number) => (at <= periods ? periodMs : OVERTIME_MS);
  let played = 0;
  for (let at = 1; at < period; at++) played += length(at);
  return played + Math.max(0, length(period) - remainingMs);
};

/** `5:11`, `0:45`: a span of game time, in whole seconds. */
export const formatSpan = (ms: number): string => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** A run counts from 7 points, with the opponent held to a third of them: 7-0, 11-2, 12-4. */
const RUN_MIN_POINTS = 7;
const RUN_MAX_SHARE = 1 / 3;
/** Longer than this, a lead built slowly is not a run. */
const RUN_MAX_MS = 8 * 60_000;
const SCORING_DROUGHT_MS = 2 * 60_000;
const FG_DROUGHT_MS = 3 * 60_000;
/** A field goal drought is worth its own line only when free throws have broken the scoring drought by this much. */
const FG_DROUGHT_LEAD_MS = 30_000;
/** Streaks of 5 or more in a row, else a near-perfect or near-empty window of 6 to 12 attempts. */
const STREAK_IN_A_ROW = 5;
const STREAK_WINDOWS = [12, 11, 10, 9, 8, 7, 6] as const;

export const INSIGHTS = {
  run: 'Run',
  scoringDrought: 'Scoring drought',
  fgDrought: 'Field goal drought',
  fgStreak: 'Field goal streak',
} as const;
export type InsightKind = keyof typeof INSIGHTS;

/** Natural case, in two parts that read on from each other: `11-2 run` `over 2:31`, `3:31` `scoring drought`. */
export interface Insight {
  readonly kind: InsightKind;
  readonly headline: string;
  readonly detail: string;
}

const OPPONENT = { away: 'home', home: 'away' } as const;

type Timed = Shot & { readonly at: number };

/** Every attempt with the game time it came at, and game time now. */
const timeline = (program: BasketballProgram, live: BasketballLive, now: EpochMs) => {
  const shots: Timed[] = live.shots.map((shot) => ({ ...shot, at: playedMs(program, shot.period, shot.remainingMs) }));
  // Now is the clock's whole second, as the scorebug shows it, so a span ticks with the clock's digits. A clock the
  // operator has not caught up yet must not put now before the last play.
  const shown = Math.floor(remainingAt(live.clock, now) / 1000) * 1000;
  return { shots, at: Math.max(playedMs(program, live.period, shown), ...shots.map((shot) => shot.at)) };
};

/**
 * The best run `side` is on: from one of its baskets in `pinned` to now, the widest margin, the shortest span on a tie.
 * The opponent's first basket after `pinned` ends it, and its span stops there.
 */
function runOf(pinned: readonly Timed[], later: readonly Timed[], side: Side, at: number): Insight | null {
  const ender = later.find((shot) => shot.made && shot.side === OPPONENT[side]);
  const made = [...pinned, ...later.slice(0, ender ? later.indexOf(ender) : later.length)].filter((shot) => shot.made);
  const end = ender?.at ?? at;
  let best: { for: number; against: number; from: number } | null = null;
  for (let start = 0; start < made.length; start++) {
    if (!pinned.includes(made[start]!) || made[start]!.side !== side || end - made[start]!.at > RUN_MAX_MS) continue;
    const window = made.slice(start);
    const points = (who: Side) => window.reduce((sum, shot) => (shot.side === who ? sum + shot.value : sum), 0);
    const run = { for: points(side), against: points(OPPONENT[side]), from: made[start]!.at };
    if (run.for < RUN_MIN_POINTS || run.against > run.for * RUN_MAX_SHARE) continue;
    if (!best || run.for - run.against >= best.for - best.against) best = run;
  }
  return best && { kind: 'run', headline: `${best.for}-${best.against} run`, detail: `over ${formatSpan(end - best.from)}` };
}

/**
 * `0 of last 8` or `7 of last 8`, the newest attempts first; null when the recent shooting is unremarkable. Of a streak
 * in a row and a window one short of it, the window only over at least two more attempts: `1 of last 8` says more
 * than `0 of last 5`, and `0 of last 8` more than `1 of last 9`.
 */
function streakOf(fieldGoals: readonly Shot[]): string | null {
  const newest = fieldGoals.toReversed();
  const candidates: { made: number; of: number; weight: number }[] = [];
  for (const made of [false, true]) {
    const end = newest.findIndex((shot) => shot.made !== made);
    const streak = end === -1 ? newest.length : end;
    if (streak >= STREAK_IN_A_ROW) candidates.push({ made: made ? streak : 0, of: streak, weight: streak + 1 });
  }
  const size = STREAK_WINDOWS.find((size) => {
    const made = newest.slice(0, size).filter((shot) => shot.made).length;
    return newest.length >= size && (made <= 1 || made >= size - 1);
  });
  if (size) candidates.push({ made: newest.slice(0, size).filter((shot) => shot.made).length, of: size, weight: size });
  const best = candidates.reduce<(typeof candidates)[number] | null>((best, candidate) => (!best || candidate.weight > best.weight ? candidate : best), null);
  return best && `${best.made} of last ${best.of}`;
}

/**
 * What stands out about `side`'s run of play, most telling first: its run, its scoring or field goal drought, its
 * field goal streak. Empty without shots. Spans are game time, so they count up with the game clock and pause at
 * halftime.
 *
 * `asOf` is how many shots there were when a cue was cued; it defaults to all of them. Each insight is read from those
 * shots, and its span runs on to now until a later shot ends it: the team's next basket ends a scoring drought, its
 * next field goal a field goal drought, the opponent's next basket a run. A drought on air therefore stops at its
 * length instead of vanishing, and the streak stays as it was cued.
 */
export function insights(program: BasketballProgram, live: BasketballLive, side: Side, now: EpochMs, asOf = live.shots.length): readonly Insight[] {
  if (live.shots.length === 0) return [];
  const { shots, at } = timeline(program, live, now);
  const pinned = shots.slice(0, asOf);
  const later = shots.slice(asOf);
  const own = pinned.filter((shot) => shot.side === side);
  const fieldGoals = own.filter((shot) => shot.value > 1);
  /** From the last pinned shot that `scores` to the first later one, or to now. */
  const span = (scores: (shot: Timed) => boolean) =>
    (later.find((shot) => shot.side === side && scores(shot))?.at ?? at) - (own.findLast(scores)?.at ?? 0);
  const scoringDrought = span((shot) => shot.made);
  const fgDrought = span((shot) => shot.made && shot.value > 1);
  const streak = streakOf(fieldGoals);
  const found: (Insight | null)[] = [
    scoringDrought < SCORING_DROUGHT_MS ? runOf(pinned, later, side, at) : null,
    scoringDrought >= SCORING_DROUGHT_MS ? { kind: 'scoringDrought', headline: formatSpan(scoringDrought), detail: 'scoring drought' } : null,
    fgDrought >= FG_DROUGHT_MS && fgDrought - scoringDrought >= FG_DROUGHT_LEAD_MS ? { kind: 'fgDrought', headline: formatSpan(fgDrought), detail: 'without a field goal' } : null,
    streak ? { kind: 'fgStreak', headline: streak, detail: 'field goals' } : null,
  ];
  return found.filter((insight) => insight !== null);
}

export interface GameFlow {
  /** The away team's lead at evenly spaced moments, from the tip to now. Below zero the home team leads. */
  readonly leads: readonly number[];
  /** When each period after the first began, as a share of the time played. */
  readonly periods: readonly number[];
  readonly largestLead: Sides<number>;
  readonly leadingMs: Sides<number>;
  /** Times the lead passed from one team to the other, through a tie or not. */
  readonly leadChanges: number;
  /** Times a basket levelled the score. */
  readonly ties: number;
}

/**
 * How the lead has moved, or null before a basket. Each moment gives the widest lead since the moment before it, so a
 * short peak still shows; the last gives the lead now.
 */
export function gameFlow(program: BasketballProgram, live: BasketballLive, now: EpochMs, moments: number): GameFlow | null {
  const { shots, at } = timeline(program, live, now);
  const baskets = shots.filter((shot) => shot.made).toSorted((a, b) => a.at - b.at);
  if (baskets.length === 0) return null;

  /** Each lead and how long it held. The first is the 0-0 from the tip. */
  const stretches: { lead: number; from: number; to: number }[] = [{ lead: 0, from: 0, to: at }];
  for (const basket of baskets) {
    const held = stretches.at(-1)!;
    held.to = basket.at;
    stretches.push({ lead: held.lead + (basket.side === 'away' ? basket.value : -basket.value), from: basket.at, to: at });
  }

  const time = (moment: number) => (moment / (moments - 1)) * at;
  const widest = (from: number, to: number) =>
    stretches.reduce((lead, each) => (each.from <= to && each.to > from && Math.abs(each.lead) > Math.abs(lead) ? each.lead : lead), 0);
  const leads = Array.from({ length: moments }, (_, moment) => (moment === moments - 1 ? stretches.at(-1)!.lead : widest(time(moment - 1), time(moment))));

  const led = { away: stretches.filter((each) => each.lead > 0), home: stretches.filter((each) => each.lead < 0) };
  const largest = (side: Side) => Math.max(0, ...led[side].map((each) => Math.abs(each.lead)));
  const leading = (side: Side) => led[side].reduce((sum, each) => sum + each.to - each.from, 0);
  const ahead = stretches.filter((each) => each.lead !== 0).map((each) => Math.sign(each.lead));
  return {
    leads,
    periods: Array.from({ length: live.period - 1 }, (_, index) => playedMs(program, index + 1, 0) / at),
    largestLead: { away: largest('away'), home: largest('home') },
    leadingMs: { away: leading('away'), home: leading('home') },
    leadChanges: ahead.filter((sign, index) => index > 0 && sign !== ahead[index - 1]).length,
    ties: stretches.slice(1).filter((each) => each.lead === 0).length,
  };
}

/** Each team's points in every period so far. */
export const pointsByPeriod = (live: BasketballLive): Sides<readonly number[]> => {
  const points = (side: Side) =>
    Array.from({ length: live.period }, (_, index) => live.shots.reduce((sum, shot) => (shot.made && shot.side === side && shot.period === index + 1 ? sum + shot.value : sum), 0));
  return { away: points('away'), home: points('home') };
};
