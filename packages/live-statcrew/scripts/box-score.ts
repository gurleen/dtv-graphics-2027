/** A StatCrew XML box score generated from a game's rosters, for the proofs. */

import type { Player, Side } from '@dtv/domain';

const stats = (jersey: number, bonus: number) => {
  const pts = jersey + 2 + bonus;
  return `min="20" fgm="${pts}" fga="${pts + 3}" fgm3="1" fga3="2" ftm="0" fta="0" tp="${pts}" treb="${jersey % 7}" ast="${jersey % 5}" stl="1" blk="0" to="1" pf="2"`;
};

/**
 * A box score whose jerseys are the rosters', the first five of each starting and on the floor, plus one player no
 * roster has. It is the first half, with seven home team fouls, so away is in the bonus and neither side has taken a
 * timeout. With `strangerOn`, the player no roster has is on the floor for the fifth starter.
 */
export function boxScore(rosters: Record<Side, readonly Player[]>, scores: Record<Side, number>, bonus: number, strangerOn = false) {
  const oncourt = (on: boolean) => `oncourt="${on ? 'Y' : 'N'}"`;
  const team = (side: Side, vh: string) => {
    const players = rosters[side].map((player, index) => {
      const jersey = Number(player.jersey);
      return `<player uni="${player.jersey}" name="${player.lastName.toUpperCase()},${player.firstName.toUpperCase()}"${index < 5 ? ' gs="1"' : ''} ${oncourt(index < (strangerOn ? 4 : 5))}><stats ${stats(jersey, bonus)}/></player>`;
    });
    return `<team vh="${vh}" id="${side}" name="${side}"><linescore score="${scores[side]}"/><totals><stats ${stats(50, bonus)} /><special pts_paint="${20 + bonus}" pts_to="9" pts_ch2="8" pts_fastb="6" pts_bench="4"/>${side === 'home' ? '<statsbyprd prd="1" pf="7"/>' : ''}</totals><player uni="TM" name="TEAM"><stats treb="2"/></player>${players.join('')}<player uni="98" name="NOBODY,UNKNOWN" ${oncourt(strangerOn)}><stats tp="2"/></player></team>`;
  };
  return `<?xml version="1.0"?><bbgame><venue><officials text="Ed Corliss, Steven Perry Jr, Tim Kelly"></officials></venue><status period="1"/>${team('away', 'V')}${team('home', 'H')}</bbgame>`;
}
