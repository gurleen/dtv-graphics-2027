/** What both Out of Town graphics say about a game, and the day their scenes, the golden test and the site preview. */

import { type Color, type EspnGameId, type OutOfTownGame, PROGRAMS, type ProgramCode, resolveTeam, type ScoreboardTeam, type SeasonId, type Side, type TeamView, Url, type World } from '@dtv/domain';
import type { ShowContext } from '@dtv/playout';
import { MAX_GAMES } from '../out_of_town_layout';
import { fail, overallRecord, ranked, requireBasketballGame, underWhite } from './shared';

export const DEFAULT_TITLE = 'Around the CAA';

/** Schools a row names shorter than the data does, by ESPN id. */
const SHORT_NAMES: Readonly<Record<string, string>> = { '350': 'UNCW', '2448': 'N.C. A&T' };

const NO_COLOR = '#2b323c' as Color;
/** The losing or trailing side's score. */
const BEHIND = 0.6;

/** Every scene draws a logo from a 1024 pixel source. ESPN's own files are 500; its resizer makes one. */
const fullSize = (logo: Url | null): Url | null => {
  const path = logo && /^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[\w/.-]+)$/.exec(logo)?.[1];
  return path ? Url.parse(`https://a.espncdn.com/combiner/i?img=${path}&w=1024&h=1024`) : logo;
};

/** The show's own team where the World has the school ESPN names, so a corrected logo or colour shows here too. */
const teamIn = (world: World, season: SeasonId, program: ProgramCode, espnId: string): TeamView | undefined => {
  const school = world.all('school').find((each) => each.espnId === espnId);
  const team = school && world.all('team').find((each) => each.schoolId === school.id && each.program === program);
  return team && resolveTeam(world, team.id, season);
};

const sideValues = (team: ScoreboardTeam, own: TeamView | undefined) => {
  const name = SHORT_NAMES[team.espnId] ?? own?.school.name ?? team.name;
  return {
    name: own ? ranked(own, name) : name,
    abbreviation: own?.brand.abbreviation ?? team.abbreviation,
    record: team.record ?? (own ? overallRecord(own) : ''),
    logo: own?.brand.logo ?? fullSize(team.logo),
    color: underWhite(own?.brand.primaryColor ?? team.color ?? NO_COLOR),
  };
};

/** One game's values. `find` looks a team up in the show's data; the scene generators have none. */
export const gameValues = (game: OutOfTownGame, find: (espnId: string) => TeamView | undefined) => {
  const [away, home] = [sideValues(game.teams.away, find(game.teams.away.espnId)), sideValues(game.teams.home, find(game.teams.home.espnId))];
  const score = (side: Side) => (game.score ? String(game.score[side]) : '');
  const opacity = (side: Side) => (game.score && game.score[side] < game.score[side === 'away' ? 'home' : 'away'] ? BEHIND : 1);
  return {
    awayName: away.name,
    homeName: home.name,
    awayAbbreviation: away.abbreviation,
    homeAbbreviation: home.abbreviation,
    awayLogo: away.logo,
    homeLogo: home.logo,
    awayColor: away.color,
    homeColor: home.color,
    awayScore: score('away'),
    homeScore: score('home'),
    awayOpacity: opacity('away'),
    homeOpacity: opacity('home'),
    // Before a game its teams' records stand where the scores will.
    awayRecord: game.score ? '' : away.record,
    homeRecord: game.score ? '' : home.record,
    period: game.period,
    clock: game.clock,
  };
};
export type GameValues = ReturnType<typeof gameValues>;

/** The day's other games and their values, for a bind. */
export const gamesOf = (context: ShowContext): { readonly sport: string; readonly games: readonly OutOfTownGame[]; readonly values: readonly GameValues[] } => {
  const { program, season } = requireBasketballGame(context);
  const games = context.outOfTown.slice(0, MAX_GAMES);
  if (games.length === 0) fail('No other conference games are known for today');
  return { sport: PROGRAMS[program].name, games, values: games.map((game) => gameValues(game, (espnId) => teamIn(context.world, season.id, program, espnId))) };
};

// --- a sample day ------------------------------------------------------------------------

const TEAMS = {
  campbell: ['2097', 'Campbell', 'CAMP', '#f58025'],
  williamMary: ['2729', 'William & Mary', 'W&M', '#103217'],
  hofstra: ['2275', 'Hofstra', 'HOF', '#00337c'],
  northeastern: ['111', 'Northeastern', 'NE', '#cc0001'],
  hampton: ['2261', 'Hampton', 'HAMP', '#0067ac'],
  ncAt: ['2448', 'N.C. A&T', 'NCAT', '#0505aa'],
  towson: ['119', 'Towson', 'TOW', '#ffc229'],
  stonyBrook: ['2619', 'Stony Brook', 'STBK', '#990000'],
  monmouth: ['2405', 'Monmouth', 'MONM', '#051844'],
  uncw: ['350', 'UNCW', 'UNCW', '#1d2f68'],
} as const;
const team = (key: keyof typeof TEAMS, record: string): ScoreboardTeam => {
  const [espnId, name, abbreviation, color] = TEAMS[key];
  return { espnId, name, abbreviation, logo: null, color: color as Color, record };
};
type Sample = Pick<OutOfTownGame, 'startsAt' | 'phase' | 'period' | 'clock' | 'score' | 'teams'>;
const SAMPLES: readonly Sample[] = [
  { startsAt: '2026-11-08T19:00:00Z', phase: 'live', period: '2nd', clock: '4:12', score: { away: 61, home: 58 }, teams: { away: team('campbell', '1-1'), home: team('williamMary', '2-0') } },
  { startsAt: '2026-11-08T19:00:00Z', phase: 'live', period: '2nd', clock: '8:45', score: { away: 52, home: 57 }, teams: { away: team('hofstra', '1-1'), home: team('northeastern', '1-1') } },
  { startsAt: '2026-11-08T20:00:00Z', phase: 'live', period: '', clock: 'Half', score: { away: 24, home: 30 }, teams: { away: team('hampton', '0-2'), home: team('ncAt', '1-1') } },
  { startsAt: '2026-11-08T20:00:00Z', phase: 'live', period: '1st', clock: '3:31', score: { away: 29, home: 32 }, teams: { away: team('towson', '2-0'), home: team('stonyBrook', '1-1') } },
  { startsAt: '2026-11-08T23:00:00Z', phase: 'before', period: '', clock: '6:00 PM', score: null, teams: { away: team('monmouth', '1-1'), home: team('uncw', '2-0') } },
];

/** Five other games on the night of the seed's Saint Joseph's at Drexel, none with a stream. Invented scores. */
export const DEMO_OUT_OF_TOWN: readonly OutOfTownGame[] = SAMPLES.map((game, index) => ({ ...game, id: String(index + 1) as EspnGameId, video: null, box: index, featured: false }));
