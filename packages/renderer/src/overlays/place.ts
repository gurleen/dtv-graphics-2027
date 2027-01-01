/** Where each box of a video wall stands while it moves, and how much of its video the boxes in front leave. Pure. */

const FRAME_MS = 1000 / 60;
/** A box going to another place on air, as when another game is featured. */
export const MOVE_MS = 44 * FRAME_MS;

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}
export interface Move {
  readonly from: Place;
  readonly to: Place;
  readonly startsAt: number;
}

export const still = (at: Place): Move => ({ from: at, to: at, startsAt: 0 });

const easeInOut = (at: number) => (at < 0.5 ? 8 * at ** 4 : 1 - 8 * (1 - at) ** 4);

export function placeAt({ from, to, startsAt }: Move, now: number): Place {
  if (from === to || now >= startsAt + MOVE_MS) return to;
  const at = easeInOut(Math.max(0, now - startsAt) / MOVE_MS);
  const mix = (a: number, b: number) => a + (b - a) * at;
  return { x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale) };
}

const same = (a: Place, b: Place) => a.x === b.x && a.y === b.y && a.scale === b.scale;

/** On to `to` from wherever it is now, or the same move when it is already going there. */
export const headed = (move: Move, to: Place, now: number): Move => (same(move.to, to) ? move : { from: placeAt(move, now), to, startsAt: now });

export interface Area {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const crosses = (a: Area, b: Area) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** What is left of `area` once `fronts` stand over it, as areas that do not overlap; null when nothing covers it. */
export function uncovered(area: Area, fronts: readonly Area[]): readonly Area[] | null {
  const over = fronts.filter((front) => crosses(front, area));
  if (!over.length) return null;
  const rows = [...new Set([area.top, area.bottom, ...over.flatMap((front) => [front.top, front.bottom])])].filter((y) => y >= area.top && y <= area.bottom).sort((a, b) => a - b);
  return rows.slice(1).flatMap((bottom, index) => {
    const top = rows[index]!;
    const across = over.filter((front) => front.top < bottom && front.bottom > top).sort((a, b) => a.left - b.left);
    const open: Area[] = [];
    let left = area.left;
    for (const front of across) {
      if (front.left > left) open.push({ left, top, right: Math.min(front.left, area.right), bottom });
      left = Math.max(left, front.right);
    }
    if (left < area.right) open.push({ left, top, right: area.right, bottom });
    return open;
  });
}
