/** What several wrestling binds read the same way. Each throws a message an operator can act on. */

import { type GameView, isProgramOf, type Player, type PlayerId, type ProgramOf, resolveTeam, type Side, type TeamView, wrestling, type WinLoss, type World } from '@dtv/domain';
import type { BindContext, ShowContext } from '@dtv/playout';
import { z } from 'zod';

export const fail = (message: string): never => {
  throw new Error(message);
};

/** The active game, when it is a wrestling dual. */
export const requireDual = (context: ShowContext): GameView & { readonly program: ProgramOf<'wrestling'> } => {
  const game = context.game ?? fail('The active show has no game');
  return isProgramOf(game.program, 'wrestling') ? { ...game, program: game.program } : fail('The active game is not a wrestling dual');
};

export const requireWrestling = (context: ShowContext): wrestling.WrestlingLive =>
  context.live?.sport === 'wrestling' ? context.live : fail('The dual has no live wrestling state');

/** A weight, or the bout the bug shows: what a cue for one bout names. */
export const BoutWeight = z.enum(['current', ...wrestling.WEIGHTS]).meta({ labels: { current: 'On the mat' } }).default('current');

export const weightOf = (live: wrestling.WrestlingLive, weight: z.output<typeof BoutWeight>): wrestling.Weight => (weight === 'current' ? wrestling.bugWeight(live) : weight);

export const playerOf = (world: World, id: PlayerId): { player: Player; team: TeamView } => {
  const player = world.get('player', id) ?? fail(`Player ${id} is gone`);
  const team = resolveTeam(world, player.teamId, player.seasonId) ?? fail(`Team ${player.teamId} is gone`);
  return { player, team };
};

/** The wrestler on one side of a bout, or null when the lineup has nobody there. */
export const wrestlerAt = (context: ShowContext, bout: wrestling.Bout, side: Side) => (bout[side] ? playerOf(context.world, bout[side]) : null);

/** The wrestler on one side of a bout; a graphic that names both cannot air with a gap in the lineup. */
export const requireWrestler = (context: ShowContext, game: GameView, weight: wrestling.Weight, bout: wrestling.Bout, side: Side) =>
  wrestlerAt(context, bout, side) ?? fail(`The lineup has no ${game.sides[side].school.shortName} wrestler at ${weight}`);

export const fullName = (person: { readonly firstName: string; readonly lastName: string }) => `${person.firstName} ${person.lastName}`.trim();

/** `11`; empty when unranked. */
export const rankOf = (player: Player | undefined) => (player?.rank ? String(player.rank) : '');

const CLASS_NAMES = { FR: 'Freshman', SO: 'Sophomore', JR: 'Junior', SR: 'Senior', GR: 'Graduate' } as const;

/** `Redshirt Junior`; empty when the roster has no class. */
export const classYearName = (player: Player) => (player.classYear ? `${player.redshirt ? 'Redshirt ' : ''}${CLASS_NAMES[player.classYear]}` : '');

/** The wrestler's season, if the world has it. */
export const seasonStatsOf = (world: World, id: PlayerId) => {
  const stats = world.get('playerStats', id)?.stats;
  return stats?.sport === 'wrestling' ? stats : undefined;
};

/** `16-1`; empty when the world has no season for the wrestler. */
export const wrestlerRecord = (world: World, player: Player) => {
  const stats = seasonStatsOf(world, player.id);
  return stats ? wrestling.recordOf(stats) : '';
};

const record = ({ wins, losses }: WinLoss) => `${wins}-${losses}`;

/** `6-1`; empty when the team has no season row. */
export const overallRecord = (team: TeamView) => (team.season ? record(team.season.overall) : '');

/** `2-0 EIWA`; empty when the team has no conference. */
export const conferenceRecord = (team: TeamView) => (team.season && team.conference ? `${record(team.season.conference)} ${team.conference.shortName}` : '');

/** `#14 Rutgers`: a team's name or acronym with its national rank, as every graphic names a team. */
export const ranked = (team: TeamView, name: string) => (team.season?.nationalRank ? `#${team.season.nationalRank} ${name}` : name);

/** Each team's colour chip and dual score, for a strip that names the teams its own way. */
export const dualScores = ({ sides }: GameView, score: { readonly away: number; readonly home: number }) => ({
  awayDualScore: String(score.away),
  homeDualScore: String(score.home),
  awayPrimaryColor: sides.away.brand.primaryColor,
  homePrimaryColor: sides.home.brand.primaryColor,
});

/** Each team's colour chip and acronym beside its dual score, as the scorebug and the result show them. */
export const dualStrip = (game: GameView, score: { readonly away: number; readonly home: number }) => ({
  awayAcronym: ranked(game.sides.away, game.sides.away.brand.abbreviation),
  homeAcronym: ranked(game.sides.home, game.sides.home.brand.abbreviation),
  ...dualScores(game, score),
});

export const SEPARATOR = '  ·  ';

/** A wordmark for dark glass sits on the strip itself; a full-colour logo needs the white chip under it. */
export function sponsorValues({ sponsor }: BindContext) {
  const onDark = sponsor?.logoOnDark ?? null;
  const onLight = sponsor?.logoOnLight ?? null;
  return { sponsorLogo: onDark ?? onLight, showSponsor: (onDark ?? onLight) !== null, sponsorChip: onDark === null && onLight !== null };
}
