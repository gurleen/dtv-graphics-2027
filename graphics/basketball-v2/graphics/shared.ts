/** What several basketball binds read the same way. Each throws a message an operator can act on. */

import { basketball, Color, type Game, type GameView, headshotUrl, isProgramOf, type Player, PlayerId, type ProgramOf, resolveTeam, type Side, type Sides, type Staff, type StaffId, type TeamId, type TeamView, type WinLoss, type World } from '@dtv/domain';
import { FALLBACK_IMAGES, type ShowContext } from '@dtv/playout';
import { z } from 'zod';

const { figureText, pct, PLAYER_GAME_STATS, StatLine, TEAM_GAME_STATS } = basketball;

export const fail = (message: string): never => {
  throw new Error(message);
};

export const requireGame = (context: ShowContext): GameView => context.game ?? fail('The active show has no game');

/** The active game, when it is a basketball game: its program keys the basketball rules. */
export const requireBasketballGame = (context: ShowContext): GameView & { readonly program: ProgramOf<'basketball'> } => {
  const game = requireGame(context);
  return isProgramOf(game.program, 'basketball') ? { ...game, program: game.program } : fail('The active game is not basketball');
};

export const requireBasketball = (context: ShowContext): basketball.BasketballLive =>
  context.live?.sport === 'basketball' ? context.live : fail('The game has no live basketball state');

export const playerOf = (world: World, id: PlayerId): { player: Player; team: TeamView } => {
  const player = world.get('player', id) ?? fail(`Player ${id} is gone`);
  const team = resolveTeam(world, player.teamId, player.seasonId) ?? fail(`Team ${player.teamId} is gone`);
  return { player, team };
};

/** The player's own headshot, else the one the server caches from the bucket for their school, program and jersey. */
export const headshotOf = (player: Player, team: TeamView) =>
  player.headshot ?? (team.school.espnId ? headshotUrl(team.school.espnId, team.team.program, player.jersey) : FALLBACK_IMAGES.headshot);

export const staffOf = (world: World, id: StaffId): { staff: Staff; team: TeamView } => {
  const staff = world.get('staff', id) ?? fail(`Staff ${id} is gone`);
  const team = resolveTeam(world, staff.teamId, staff.seasonId) ?? fail(`Team ${staff.teamId} is gone`);
  return { staff, team };
};

export const fullName = (person: { readonly firstName: string; readonly lastName: string }) => `${person.firstName} ${person.lastName}`.trim();

/** `J. Reed`, or the last name alone when the roster has no first name. */
export const initialedName = (player: Player) => {
  const initial = player.firstName.trim().slice(0, 1);
  return initial ? `${initial}. ${player.lastName}` : player.lastName;
};

/** The team's players with a line in tonight's game. `live.players` has no team key, so each id resolves through the world. */
export const teamLinesTonight = (world: World, live: basketball.BasketballLive, teamId: TeamId) =>
  Object.entries(live.players).flatMap(([id, line]) => {
    const player = world.get('player', PlayerId.parse(id));
    return player?.teamId === teamId ? [{ player, line }] : [];
  });

/** Whoever has the most of a stat tonight, ties by name; undefined while nobody has any. */
export const leaderOf = (lines: ReturnType<typeof teamLinesTonight>, stat: basketball.PlayerGameStatKey) => {
  const { rank } = PLAYER_GAME_STATS[stat];
  return lines.filter(({ line }) => rank(line) > 0).sort((a, b) => rank(b.line) - rank(a.line) || fullName(a.player).localeCompare(fullName(b.player)))[0];
};

/** The team stats both halftime graphics show, in order. */
export const HALFTIME_STATS: readonly basketball.TeamGameStatKey[] = ['fg', 'threes', 'ft', 'reb', 'ast', 'to'];

/** Both teams' figures for a stat, each with the percentage of makes to `digits` places. */
export const teamFigures = (live: basketball.BasketballLive, key: basketball.TeamGameStatKey, digits = 1) => {
  const { name, figure } = TEAM_GAME_STATS[key];
  const printed = (side: Side) => {
    const own = figure(live, side) ?? fail(`No feed has counted ${name.toLowerCase()} yet`);
    return { value: figureText(own), detail: typeof own === 'number' ? '' : pct(own.made, own.attempted, digits) };
  };
  const [away, home] = [printed('away'), printed('home')];
  return { awayValue: away.value, awayDetail: away.detail, homeValue: home.value, homeDetail: home.detail };
};

/** Two numbers as a slider compares them, the higher ahead. */
export const compared = (label: string, figures: Sides<number>, print: (figure: number) => string = String) => ({
  label,
  awayValue: print(figures.away),
  awayDetail: '',
  homeValue: print(figures.home),
  homeDetail: '',
  awayLeads: figures.away > figures.home,
  homeLeads: figures.away < figures.home,
});

const CLASS_NAMES = { FR: 'Freshman', SO: 'Sophomore', JR: 'Junior', SR: 'Senior', GR: 'Graduate' } as const;

/** `Redshirt Junior`; empty when the roster has no class. */
export const classYearName = (player: Player) => (player.classYear ? `${player.redshirt ? 'Redshirt ' : ''}${CLASS_NAMES[player.classYear]}` : '');

/** A team as the active show's game season sees it, for a graphic that names a team by id. */
export const teamOf = (context: ShowContext, id: TeamId): TeamView => resolveTeam(context.world, id, requireGame(context).season.id) ?? fail(`Team ${id} is gone`);

/** A team's earliest game after `after`; with `at: 'home'`, its earliest at home. */
export const nextGameOf = (world: World, after: Game, teamId: TeamId, at?: 'home'): Game | undefined =>
  world
    .all('game')
    .filter((game) => game.id !== after.id && (game.homeTeamId === teamId || (at !== 'home' && game.awayTeamId === teamId)) && Date.parse(game.startsAt) > Date.parse(after.startsAt))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];

export const record = ({ wins, losses }: WinLoss) => `${wins}-${losses}`;

/** `14-6`; empty when the team has no season row. */
export const overallRecord = (team: TeamView) => (team.season ? record(team.season.overall) : '');

/** `6-3 CAA`; empty when the team has no conference. */
export const conferenceRecord = (team: TeamView) => (team.season && team.conference ? `${record(team.season.conference)} ${team.conference.shortName}` : '');

/** `14`; empty when the team is unranked. */
export const rankOf = (team: TeamView) => (team.season?.nationalRank ? String(team.season.nationalRank) : '');

/** `#14 Drexel`: a team's name with its national rank, as every graphic about a current game names a team. */
export const ranked = (team: TeamView, name = team.school.name) => (rankOf(team) ? `#${rankOf(team)} ${name}` : name);

/** Both teams' logos and primary colours, as most scenes name them. */
export const brandValues = ({ sides: { away, home } }: GameView) => ({
  awayLogo: away.brand.logo,
  homeLogo: home.brand.logo,
  awayPrimaryColor: away.brand.primaryColor,
  homePrimaryColor: home.brand.primaryColor,
});

/** WCAG relative luminance, 0 to 1, of a colour whose channels are scaled by `shade`. */
const luminance = (color: string, shade = 1) => {
  const channel = (at: number) => {
    const value = (parseInt(color.slice(at, at + 2), 16) / 255) * shade;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};

/** A team row is its primary colour at 78% over dark glass. */
const ROW_SHADE = 0.78;
/** WCAG's minimum for large text. */
const MIN_CONTRAST = 3;

export const WHITE = Color.parse('#ffffff');

type TeamColors = Pick<TeamView['brand'], 'primaryColor' | 'secondaryColor'>;

const orWhite = (color: Color, behind: number): Color => {
  const own = luminance(color);
  return (Math.max(behind, own) + 0.05) / (Math.min(behind, own) + 0.05) >= MIN_CONTRAST ? color : WHITE;
};

/** A team's colour on a row whose figures are always white: its own, darkened where white would not read on it (Towson's gold). */
export const underWhite = (color: Color): Color => {
  let shade = 1;
  while (1.05 / (luminance(color, ROW_SHADE * shade) + 0.05) < MIN_CONTRAST) shade -= 0.02;
  const channel = (at: number) => Math.round(parseInt(color.slice(at, at + 2), 16) * shade).toString(16).padStart(2, '0');
  return shade === 1 ? color : Color.parse(`#${channel(1)}${channel(3)}${channel(5)}`);
};

/** A figure's colour on its team's row: the team's secondary, or white where the secondary would not read. */
export const scoreColor = ({ primaryColor, secondaryColor }: TeamColors): Color => orWhite(secondaryColor, luminance(primaryColor, ROW_SHADE));

/** The same for a figure on a slider's dark glass. */
export const glassColor = ({ secondaryColor }: TeamColors): Color => orWhite(secondaryColor, luminance('#0e1116'));

/** The colours of two figures compared: the leader's cell fills with its team's primary, so its figure takes the secondary. */
export const figureColors = ({ awayLeads, homeLeads }: { readonly awayLeads: boolean; readonly homeLeads: boolean }, away: TeamColors, home: TeamColors) => ({
  awayColor: awayLeads ? scoreColor(away) : WHITE,
  homeColor: homeLeads ? scoreColor(home) : WHITE,
});

/** What both matchup graphics show: the two teams' names, records, brands and the venue. */
export const matchupValues = (game: GameView) => {
  const { sides, venue } = game;
  return {
    ...brandValues(game),
    awaySecondaryColor: sides.away.brand.secondaryColor,
    homeSecondaryColor: sides.home.brand.secondaryColor,
    awaySchool: ranked(sides.away),
    homeSchool: ranked(sides.home),
    awayOverallRecord: overallRecord(sides.away),
    homeOverallRecord: overallRecord(sides.home),
    awayConferenceRecord: conferenceRecord(sides.away),
    homeConferenceRecord: conferenceRecord(sides.home),
    venueName: venue?.name ?? '',
    venueLocation: venue ? `${venue.city}, ${venue.state}` : '',
  };
};

/** A pick from a stat catalogue: its keys, labelled as the graphic prints them, so a form offers `FG%` and not `fgPct`. */
export const statKey = <K extends string>(stats: Record<K, { readonly label: string }>) =>
  z.enum(Object.keys(stats) as [K, ...K[]]).meta({ labels: Object.fromEntries(Object.entries<{ label: string }>(stats).map(([key, stat]) => [key, stat.label])) });

/** The player's basketball season totals, if the world has them. */
export const seasonStatsOf = (world: World, id: PlayerId) => {
  const stats = world.get('playerStats', id)?.stats;
  return stats?.sport === 'basketball' ? stats : undefined;
};

/** The player's line in tonight's game, if there is one. */
export const tonightOf = (context: ShowContext, id: PlayerId) => (context.live?.sport === 'basketball' ? context.live.players[id] : undefined);

/**
 * The player's line while the game has a box score: one it has no line for has done nothing yet. Undefined without one,
 * when nothing is known of anybody.
 */
export const lineTonight = (live: basketball.BasketballLive, id: PlayerId): basketball.StatLine | undefined =>
  live.players[id] ?? (Object.keys(live.players).length > 0 ? StatLine.parse({}) : undefined);

const DEPTH: Readonly<Record<string, number>> = { G: 0, F: 1, C: 2 };
/** Guards first, centers last; a `G/F` stands between guards and forwards. */
const depthOf = (player: Player) => {
  const positions = player.position.split('/').map((code) => DEPTH[code.trim().toUpperCase()] ?? 1);
  return positions.reduce((sum, depth) => sum + depth, 0) / positions.length;
};

/** A side's five on the floor, guards first and then by jersey, each with their line tonight. */
export const floorOf = (context: ShowContext, side: Side) => {
  const live = requireBasketball(context);
  if (live.onCourt[side].length === 0) fail(`${requireGame(context).sides[side].school.shortName}'s five on the floor are not set`);
  return live.onCourt[side]
    .map((id) => ({ ...playerOf(context.world, id), line: lineTonight(live, id) }))
    .sort((a, b) => depthOf(a.player) - depthOf(b.player) || Number(a.player.jersey) - Number(b.player.jersey) || a.player.jersey.localeCompare(b.player.jersey));
};

/** The other side of the game from `team`, or undefined when `team` is not playing in it. */
export const opponentOf = ({ game, sides }: GameView, team: TeamId): TeamView | undefined =>
  game.awayTeamId === team ? sides.home : game.homeTeamId === team ? sides.away : undefined;

const STARTERS = 5;

/** Jersey numbers to start in place of the game's starters, one per slot. A blank slot keeps the game's starter. */
export const StarterNumbers = z
  .array(z.string().regex(/^\d{0,2}$/, 'A jersey number is one or two digits').meta({ numeric: true }))
  .length(STARTERS);

/** No jersey in any slot: the game's own starters. */
export const NO_STARTER_NUMBERS: readonly string[] = Array<string>(STARTERS).fill('');

/** A side's starting five in slot order: the game's starters, each slot with a jersey in `numbers` taken by that player on the roster. */
export const startersOf = (context: ShowContext, side: Side, numbers: readonly string[] = []) => {
  const { sides, season } = requireGame(context);
  const live = requireBasketball(context);
  const roster = context.world.roster(sides[side].team.id, season.id);
  return Array.from({ length: STARTERS }, (_, slot) => {
    const jersey = numbers[slot] ?? '';
    if (!jersey) return live.starters[side][slot];
    return roster.find((player) => player.jersey === jersey)?.id ?? fail(`${sides[side].school.name} has no #${jersey} on its ${season.id} roster`);
  }).flatMap((id) => (id === undefined ? [] : [playerOf(context.world, id)]));
};
