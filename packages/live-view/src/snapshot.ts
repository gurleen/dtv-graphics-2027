/** One game as the live page stores it (contract version 1), built from the show server's own values. Pure; no IO. */

import type { StatcrewFeed, StatcrewPlay } from '@dtv/api';
import { type basketball, type ClassYear, type Clock, type EpochMs, type GameView, isProgramOf, type Player, type ProgramOf, type Side, SIDES, type Sides, type TeamView, type WinLoss } from '@dtv/domain';

export interface LivePlayer {
  readonly id: string;
  readonly espnId: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly jersey: string;
  readonly position: string;
  readonly classYear: ClassYear | null;
  readonly redshirt: boolean;
  readonly hometown: string | null;
  readonly headshot: string | null;
}

export interface LiveTeam {
  readonly id: string;
  /** Joins the team to the page's season data. */
  readonly espnId: string | null;
  readonly name: string;
  readonly shortName: string;
  readonly mascot: string;
  readonly abbreviation: string;
  readonly primaryColor: string | null;
  readonly secondaryColor: string | null;
  readonly logo: string | null;
  readonly overall: WinLoss | null;
  readonly conference: WinLoss | null;
  readonly conferenceName: string | null;
  readonly streak: string | null;
  readonly conferenceRank: number | null;
  readonly nationalRank: number | null;
  readonly players: readonly LivePlayer[];
}

export interface LiveSnapshot {
  readonly version: 1;
  /** The receiver shifts each running clock's `since` by its own time less this, so it is the time of the send. */
  readonly sentAt: EpochMs;
  readonly game: {
    readonly id: string;
    readonly program: ProgramOf<'basketball'>;
    readonly season: string;
    readonly startsAt: string | null;
    readonly title: string | null;
    readonly conferenceGame: boolean;
    readonly venue: { readonly name: string; readonly city: string; readonly state: string } | null;
    readonly espnId: string | null;
  };
  readonly teams: Sides<LiveTeam>;
  readonly live: {
    readonly phase: basketball.Phase;
    readonly period: number;
    readonly clock: Clock;
    readonly shotClock: Clock | null;
    readonly score: Sides<number>;
    readonly timeouts: Sides<number> | null;
    readonly bonus: Sides<boolean> | null;
    readonly possession: Side | null;
    readonly starters: Sides<readonly string[]>;
    readonly team: Sides<basketball.StatLine>;
    readonly players: Readonly<Record<string, basketball.StatLine>>;
    readonly shots: readonly basketball.Shot[];
  };
  readonly plays: readonly StatcrewPlay[];
  /** Null has the page work them out from `plays`. */
  readonly linescores: Sides<readonly number[]> | null;
}

export type BasketballView = GameView & { readonly program: ProgramOf<'basketball'> };
export const isBasketballView = (view: GameView): view is BasketballView => isProgramOf(view.program, 'basketball');

/** A path the show server serves, such as `/headshots/...`, does not load on the remote page. */
const absolute = (url: string | null): string | null => (url && /^https?:\/\//.test(url) ? url : null);

const playerOf = (player: Player): LivePlayer => ({
  id: player.id,
  espnId: /^espn:(.+)$/.exec(player.sourceKey ?? '')?.[1] ?? null,
  firstName: player.firstName,
  lastName: player.lastName,
  jersey: player.jersey,
  position: player.position,
  classYear: player.classYear,
  redshirt: player.redshirt,
  hometown: player.hometown,
  headshot: absolute(player.headshot),
});

const teamOf = ({ team, school, season, conference, brand }: TeamView, roster: readonly Player[]): LiveTeam => ({
  id: team.id,
  espnId: school.espnId,
  name: school.name,
  shortName: school.shortName,
  mascot: school.mascot,
  abbreviation: brand.abbreviation,
  primaryColor: brand.primaryColor,
  secondaryColor: brand.secondaryColor,
  logo: absolute(brand.logo),
  overall: season?.overall ?? null,
  conference: season?.conference ?? null,
  conferenceName: conference?.shortName ?? null,
  streak: season?.streak ?? null,
  conferenceRank: season?.rank ?? null,
  nationalRank: season?.nationalRank ?? null,
  players: roster.map(playerOf),
});

/** `statcrew` is the server's StatCrew feed, whichever game it last ran for; its plays count only for this one. */
export function buildSnapshot(
  view: BasketballView,
  rosters: Sides<readonly Player[]>,
  live: basketball.BasketballLive,
  statcrew: Pick<StatcrewFeed, 'game' | 'events'>,
  now: EpochMs,
): LiveSnapshot {
  const { game, venue } = view;
  // The live state keeps the line of a player deleted from the data mid-game, and the page has no one to show it for.
  const listed = new Set<string>(SIDES.flatMap((side) => rosters[side].map((player) => player.id)));
  return {
    version: 1,
    sentAt: now,
    game: {
      id: game.id,
      program: view.program,
      season: game.seasonId,
      startsAt: game.startsAt,
      title: game.title,
      conferenceGame: game.conferenceGame,
      venue: venue ? { name: venue.name, city: venue.city, state: venue.state } : null,
      espnId: null,
    },
    teams: { away: teamOf(view.sides.away, rosters.away), home: teamOf(view.sides.home, rosters.home) },
    live: {
      phase: live.phase,
      period: live.period,
      clock: live.clock,
      shotClock: live.shotClock,
      score: live.score,
      timeouts: live.timeouts,
      bonus: live.bonus,
      possession: live.possession,
      starters: { away: live.starters.away.filter((id) => listed.has(id)), home: live.starters.home.filter((id) => listed.has(id)) },
      team: live.team,
      players: Object.fromEntries(Object.entries(live.players).filter(([id]) => listed.has(id))),
      shots: live.shots,
    },
    plays: statcrew.game === game.id ? statcrew.events : [],
    linescores: null,
  };
}
