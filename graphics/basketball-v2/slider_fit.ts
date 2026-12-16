/**
 * The room on a Scorebug Slider. The generators draw with these numbers and the binds share them out, because Rive will
 * not: a slab stops at the right safe margin, and a line that does not fit there is cut, not shrunk. So a bind gives its
 * lines the width they may take, and a longer line shrinks to it.
 */

import { textWidth } from './zuume';

/** Action safe, on both sides. The scorebug stands on the left one. */
const SAFE_MARGIN = 96;
export const BUG_WIDTH = 432;
/** The scorebug's right edge, where every slab starts. */
export const JOINT_X = SAFE_MARGIN + BUG_WIDTH;
/** From there to the right margin. */
export const MAX_WIDTH = 1920 - SAFE_MARGIN - JOINT_X;
/** The cap in the team's colour at the slab's far end. */
export const CAP = 8;

/** The widest a line may be for all of them to fit `room`: short lines keep their width, and long ones split what is left. */
export const shareOf = (widths: readonly number[], room: number): number => {
  let left = room;
  for (const [index, width] of widths.toSorted((a, b) => a - b).entries()) {
    const share = left / (widths.length - index);
    if (width > share) return Math.floor(share);
    left -= width;
  }
  return room;
};

export const TEAM_STATS = { logoWidth: 96, columnWidth: 196 } as const;

/** The slab's width for `columns` figures. */
export const teamStatsWidth = (columns: number) => TEAM_STATS.logoWidth + columns * TEAM_STATS.columnWidth + CAP;

export const INFO = { logoWidth: 132, padding: 30, headlineSize: 62, detailSize: 32 } as const;

/** How wide a column's text may be on the slider that shows `columns`. */
export const infoColumnWidth = (columns: readonly { readonly headline: string; readonly detail: string }[], showsLogo: boolean): number =>
  shareOf(
    columns.map(({ headline, detail }) => Math.max(textWidth(headline, INFO.headlineSize), textWidth(detail, INFO.detailSize))),
    MAX_WIDTH - CAP - (showsLogo ? INFO.logoWidth : 0) - columns.length * 2 * INFO.padding,
  );

export const PLAYER = {
  bustWidth: 156,
  /** Between the headshot and the name, and between the name and the first fact. */
  nameGap: 18,
  nameEnd: 30,
  nameMaxWidth: 460,
  nameSize: 62,
  detailSize: 32,
  factPadding: 28,
  factMinWidth: 136,
  valueSize: 62,
  labelSize: 30,
} as const;

/** The line under a player's name: `#5  ·  GUARD  ·  JUNIOR`, between the number sign and the rest. */
export const NUMBER_GAP = '  ·  ';

/** How wide a fact's text may be beside this player's name. */
export const playerFactWidth = (
  player: { readonly firstName: string; readonly lastName: string; readonly jerseyNumber: string; readonly detail: string },
  facts: readonly { readonly value: string; readonly label: string }[],
): number => {
  const { bustWidth, nameGap, nameEnd, nameMaxWidth, nameSize, detailSize, factPadding, factMinWidth, valueSize, labelSize } = PLAYER;
  const name = textWidth(`${player.firstName} `, nameSize, 'regular') + textWidth(player.lastName, nameSize);
  const detail = textWidth('#', detailSize, 'regular') + textWidth(`${player.jerseyNumber}${NUMBER_GAP}${player.detail}`, detailSize);
  return shareOf(
    facts.map(({ value, label }) => Math.max(textWidth(value, valueSize), textWidth(label, labelSize), factMinWidth - 2 * factPadding)),
    MAX_WIDTH - CAP - (bustWidth + nameGap + Math.min(nameMaxWidth, Math.ceil(Math.max(name, detail))) + nameEnd) - facts.length * 2 * factPadding,
  );
};
