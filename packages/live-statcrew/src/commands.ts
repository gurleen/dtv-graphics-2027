/** Turns a parsed box score into the `game.apply` commands that write it. Pure. */

import { basketball, type PlayerId, type ProgramOf, type Side, SIDES, type Sides } from '@dtv/domain';
import type { StatcrewGame } from './statcrew';

export interface Commands {
  readonly commands: basketball.BasketballCommand[];
  /** `home #23 SMITH,JOHN`: on the StatCrew file but not on the roster, so no command names them. */
  readonly unmatched: string[];
}

const FIVE = 5;

/** NCAA: four a game, at most three carried into the second half, and one more for each overtime. */
const TIMEOUTS = 4;
const SECOND_HALF_CARRY = 3;
/** NCAA: the bonus starts on the opponent's 7th foul of a half or 5th of a quarter; overtime continues the last period. */
const BONUS_FOULS = { halves: 7, quarters: 5 } as const;

const OTHER = { away: 'home', home: 'away' } as const;

/** Each side's timeouts left, from the file's `TIMEOUT` plays. A media timeout is charged to a team but is not the team's. */
function timeoutsLeft(game: StatcrewGame, period: number, periods: number): Sides<number> {
  const used = (side: Side, at: number) =>
    game.plays.filter((play) => play.side === side && play.period === at && play.action === 'TIMEOUT' && play.type !== 'MEDIA').length;
  const left = (side: Side) => {
    let remaining = TIMEOUTS;
    for (let at = 1; at <= period; at++) {
      if (periods === 2 && at === 2) remaining = Math.min(remaining, SECOND_HALF_CARRY);
      if (at > periods) remaining++;
      remaining = Math.max(0, remaining - used(side, at));
    }
    return remaining;
  };
  return { away: left('away'), home: left('home') };
}

/** Whether each side shoots the bonus: the other side's team fouls this half or quarter, overtime counting as the last one. */
function inBonus(game: StatcrewGame, period: number, periods: number): Sides<boolean> {
  const from = Math.min(period, periods);
  const fouls = (side: Side) => [...game.teams[side].fouls].reduce((sum, [at, count]) => (at >= from && at <= period ? sum + count : sum), 0);
  const limit = periods === 2 ? BONUS_FOULS.halves : BONUS_FOULS.quarters;
  return { away: fouls(OTHER.away) >= limit, home: fouls(OTHER.home) >= limit };
}

const SHOT_VALUE = { FT: 1, '3PTR': 3 } as const;

/** `5:11` as milliseconds, or null for a time StatCrew left blank or garbled. */
const clockMs = (time: string): number | null => {
  const match = /^(\d+):(\d{2})$/.exec(time.trim());
  return match ? (Number(match[1]) * 60 + Number(match[2])) * 1000 : null;
};

/** Every `GOOD` and `MISS` play with a side and a time, in the file's order. Any type but `FT` and `3PTR` is a 2. */
export function shotsOf(game: StatcrewGame): basketball.Shot[] {
  return game.plays.flatMap((play) => {
    const remainingMs = clockMs(play.time);
    if ((play.action !== 'GOOD' && play.action !== 'MISS') || !play.side || remainingMs === null || play.period < 1) return [];
    const value = SHOT_VALUE[play.type as keyof typeof SHOT_VALUE] ?? 2;
    return [{ period: play.period, remainingMs, side: play.side, value, made: play.action === 'GOOD' }];
  });
}

/**
 * Only the `stats` group is written, timeouts and bonus included: the score and clock are AllSport's or the operator's. A player off the roster is reported and skipped,
 * because the server refuses a whole batch that names one (NOT_IN_GAME). Timeouts and bonus
 * need the period, so a file with neither a `<status>` nor a play leaves them alone.
 */
export function commandsFor(game: StatcrewGame, rosters: Sides<ReadonlyMap<string, PlayerId>>, program: ProgramOf<'basketball'>): Commands {
  const commands: basketball.BasketballCommand[] = [];
  const unmatched: string[] = [];
  const period = game.period ?? game.plays.at(-1)?.period;
  const periods = game.periods ?? basketball.BASKETBALL_FORMAT[program].periods;
  const timeouts = period ? timeoutsLeft(game, period, periods) : null;
  const bonus = period ? inBonus(game, period, periods) : null;
  for (const side of SIDES) {
    const team = game.teams[side];
    const matched = team.players.flatMap((player) => {
      const id = rosters[side].get(player.uni);
      if (!id) unmatched.push(`${side} #${player.uni} ${player.name}`);
      return id ? [{ id, player }] : [];
    });
    const starters = matched.filter(({ player }) => player.starter).map(({ id }) => id);
    const marksFloor = team.players.some((player) => player.onCourt !== null);
    const floor = matched.filter(({ player }) => player.onCourt).map(({ id }) => id);
    const known = floor.length === FIVE && team.players.filter((player) => player.onCourt).length === FIVE;
    commands.push(
      ...(timeouts ? [{ type: 'timeouts' as const, side, remaining: timeouts[side] }] : []),
      ...(bonus ? [{ type: 'bonus' as const, side, value: bonus[side] }] : []),
      { type: 'teamLine', side, line: team.line },
      ...(team.pointsFrom ? [{ type: 'pointsFrom' as const, side, points: team.pointsFrom }] : []),
      ...matched.map(({ id, player }) => ({ type: 'playerLine' as const, player: id, line: player.line })),
      ...(starters.length === FIVE ? [{ type: 'starters' as const, side, players: starters }] : []),
      // Nobody, rather than the last five, when the file marks another number or one of them is off the roster.
      ...(marksFloor ? [{ type: 'onCourt' as const, side, players: known ? floor : [] }] : []),
    );
  }
  // A file without the names leaves them as they are.
  if (game.officials.length) commands.push({ type: 'officials', names: [...game.officials] });
  commands.push({ type: 'shots', shots: shotsOf(game) });
  return { commands, unmatched };
}
