/** Who is on the floor, as an operator sets it while no stats feed does. */

import type { PlayerId } from '@dtv/domain';

export const FIVE = 5;

/** The picks with `player` put on the floor, or taken off it. */
export const toggled = (picks: readonly PlayerId[], player: PlayerId): readonly PlayerId[] =>
  picks.includes(player) ? picks.filter((each) => each !== player) : [...picks, player];

export const sameFive = (a: readonly PlayerId[], b: readonly PlayerId[]): boolean => a.length === b.length && a.every((player) => b.includes(player));

/** What the picks still need: `5 on the floor`, `4 picked, 1 to go`, `6 picked, 1 too many`. */
export const floorText = (count: number): string => {
  if (count === 0) return 'Floor not set';
  if (count === FIVE) return '5 on the floor';
  return count < FIVE ? `${count} picked, ${FIVE - count} to go` : `${count} picked, ${count - FIVE} too many`;
};
