/**
 * The other games of the active game's conference that day: ESPN's public scoreboard, read into the few facts the
 * Out of Town graphics show. Not entities and not live state: nothing here is stored, the server asks ESPN again.
 */

import { z } from 'zod';
import { toColor } from './imports/espn';
import { Color, type Sides, Url } from './primitives';
import { type ProgramCode, PROGRAMS, type ProgramOf } from './programs';

/** ESPN's id of a game. It names the game's stream too, so it must be safe in a URL path. */
export const EspnGameId = z.string().regex(/^\d{1,20}$/).brand<'EspnGameId'>();
export type EspnGameId = z.infer<typeof EspnGameId>;

/** A team as ESPN names it. A bind prefers the school with the same `espnId`, and falls back to this for one the World lacks. */
export interface ScoreboardTeam {
  readonly espnId: string;
  readonly name: string;
  readonly abbreviation: string;
  readonly logo: Url | null;
  readonly color: Color | null;
  /** `9-4`; null when ESPN gives none. */
  readonly record: string | null;
}

export interface ScoreboardGame {
  readonly id: EspnGameId;
  readonly startsAt: string;
  /** `off` is a game that is not being played: postponed, canceled, suspended. */
  readonly phase: 'before' | 'live' | 'final' | 'off';
  /** `3rd`, over a clock. Empty when `clock` says it all. */
  readonly period: string;
  /** `4:12`, `Half`, `Final/OT`, `6:00 PM`, `Postponed`. */
  readonly clock: string;
  readonly teams: Sides<ScoreboardTeam>;
  /** Null until the game starts. */
  readonly score: Sides<number> | null;
}

/** A game on the Out of Town graphics: its score, and its video when it has a stream. */
export interface OutOfTownGame extends ScoreboardGame {
  /** `url` is where the server relays the stream. It plays whether or not it is `shown`. */
  readonly video: { readonly url: Url; readonly shown: boolean } | null;
  /** Its box on the full screen: 0 is first, and the large one while a game is `featured`. */
  readonly box: number;
  readonly featured: boolean;
}

const LEAGUES = { mbb: 'mens-college-basketball', wbb: 'womens-college-basketball' } as const satisfies Record<ProgramOf<'basketball'>, string>;

/** The day a game is on, in New York, as `2027-01-01`. */
export const easternDay = (startsAt: string | number): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', dateStyle: 'short' }).format(new Date(startsAt));

/** Where ESPN has the conference's games of a day, or null for a program it has no scoreboard for. `conference` is its ESPN id. */
export function scoreboardPath(program: ProgramCode, conference: string, day: string): string | null {
  if (PROGRAMS[program].sport !== 'basketball') return null;
  return `/apis/site/v2/sports/basketball/${LEAGUES[program as keyof typeof LEAGUES]}/scoreboard?groups=${conference}&dates=${day.replaceAll('-', '')}&limit=100`;
}

const Competitor = z.object({
  homeAway: z.enum(['home', 'away']),
  score: z.string().optional(),
  records: z.array(z.object({ type: z.string().optional(), summary: z.string() })).optional(),
  team: z.object({
    id: z.string(),
    location: z.string().optional(),
    shortDisplayName: z.string().optional(),
    displayName: z.string().optional(),
    abbreviation: z.string().optional(),
    color: z.string().optional(),
    logo: z.string().optional(),
  }),
});
const Event = z.object({
  id: EspnGameId,
  date: z.string(),
  competitions: z
    .array(
      z.object({
        timeValid: z.boolean().optional(),
        competitors: z.array(Competitor),
        status: z.object({
          period: z.number().default(0),
          displayClock: z.string().default(''),
          type: z.object({ name: z.string(), state: z.string(), completed: z.boolean().default(false), description: z.string().default('') }),
        }),
      }),
    )
    .min(1),
});
const Scoreboard = z.object({ events: z.array(z.unknown()) });

const ORDINALS = ['1st', '2nd', '3rd', '4th'] as const;

/** `3rd`, `OT`, `2OT`: the women play quarters and the men halves. */
function periodName(program: ProgramCode, period: number): string {
  const regulation = PROGRAMS[program].gender === 'women' ? 4 : 2;
  if (period <= regulation) return ORDINALS[Math.max(period, 1) - 1]!;
  const overtime = period - regulation;
  return overtime === 1 ? 'OT' : `${overtime}OT`;
}

const startTime = (startsAt: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(startsAt)).replace(/\s/g, ' ');

type Status = z.infer<typeof Event>['competitions'][number]['status'];

function phaseOf(program: ProgramCode, startsAt: string, timeKnown: boolean, { period, displayClock, type }: Status): Pick<ScoreboardGame, 'phase' | 'period' | 'clock'> {
  if (type.state === 'pre') return { phase: 'before', period: '', clock: timeKnown ? startTime(startsAt) : 'TBD' };
  if (type.state === 'post') {
    if (!type.completed) return { phase: 'off', period: '', clock: type.description || 'Postponed' };
    const regulation = PROGRAMS[program].gender === 'women' ? 4 : 2;
    return { phase: 'final', period: '', clock: period > regulation ? `Final/${periodName(program, period)}` : 'Final' };
  }
  if (type.name === 'STATUS_HALFTIME') return { phase: 'live', period: '', clock: 'Half' };
  if (type.name === 'STATUS_END_PERIOD') return { phase: 'live', period: 'End', clock: periodName(program, period) };
  if (type.name === 'STATUS_IN_PROGRESS') return { phase: 'live', period: periodName(program, period), clock: displayClock };
  return { phase: 'live', period: periodName(program, period), clock: displayClock || type.description };
}

const team = ({ team: each, records }: z.infer<typeof Competitor>): ScoreboardTeam => {
  const logo = Url.safeParse(each.logo);
  return {
    espnId: each.id,
    name: each.shortDisplayName ?? each.location ?? each.displayName ?? 'TBD',
    abbreviation: each.abbreviation ?? each.shortDisplayName ?? 'TBD',
    logo: logo.success ? logo.data : null,
    color: toColor(each.color ?? ''),
    record: (records?.find((record) => record.type === 'total') ?? records?.[0])?.summary ?? null,
  };
};

/**
 * ESPN's scoreboard as games in the order they start, so a box keeps its place all day. An event it cannot read is left
 * out and named in `skipped`; a reply that is not a scoreboard throws.
 */
export function parseScoreboard(json: unknown, program: ProgramCode): { readonly games: readonly ScoreboardGame[]; readonly skipped: readonly string[] } {
  const skipped: string[] = [];
  const games = Scoreboard.parse(json).events.flatMap((raw): ScoreboardGame[] => {
    const event = Event.safeParse(raw);
    const competition = event.data?.competitions[0];
    const away = competition?.competitors.find((each) => each.homeAway === 'away');
    const home = competition?.competitors.find((each) => each.homeAway === 'home');
    if (!event.success || !competition || !away || !home) {
      skipped.push(String((raw as { id?: unknown } | null)?.id ?? 'unknown'));
      return [];
    }
    const state = phaseOf(program, event.data.date, competition.timeValid ?? true, competition.status);
    const played = state.phase === 'live' || state.phase === 'final';
    return [
      {
        id: event.data.id,
        startsAt: event.data.date,
        ...state,
        teams: { away: team(away), home: team(home) },
        score: played ? { away: Number(away.score) || 0, home: Number(home.score) || 0 } : null,
      },
    ];
  });
  games.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
  return { games, skipped };
}
