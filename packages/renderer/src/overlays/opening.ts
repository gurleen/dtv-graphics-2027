/** How far open each box of a video wall is, over time. Pure; the wall asks once per animation frame. */

const FRAME_MS = 1000 / 60;
/** A box shown or hidden while the graphic is on air. */
const CHANGE_MS = 24 * FRAME_MS;

/** A move from `from` to `to`, 0 closed and 1 open. */
export interface Opening {
  readonly from: number;
  readonly to: number;
  readonly startsAt: number;
  readonly endsAt: number;
}

export const CLOSED: Opening = { from: 0, to: 0, startsAt: 0, endsAt: 0 };

const easeOut = (at: number) => 1 - (1 - at) ** 4;

export function openness({ from, to, startsAt, endsAt }: Opening, now: number): number {
  if (now >= endsAt) return to;
  if (now <= startsAt) return from;
  return from + (to - from) * easeOut((now - startsAt) / (endsAt - startsAt));
}

export const moving = (opening: Opening, now: number): boolean => now < opening.endsAt;

export interface WallTiming {
  readonly intro: readonly [start: number, end: number];
  readonly stagger: number;
  readonly outro: readonly [start: number, end: number];
}

/** When the wall was taken and, later, cleared; null before each. */
export interface WallClock {
  readonly playedAt: number | null;
  readonly stoppedAt: number | null;
}

/**
 * Where a box goes next, or the same object when it is already on its way. It opens at its turn in the intro, or as
 * soon as its stream is ready after that, and closes with the outro.
 */
export function aim(opening: Opening, { index, open, now, clock, timing }: { readonly index: number; readonly open: boolean; readonly now: number; readonly clock: WallClock; readonly timing: WallTiming }): Opening {
  const leaving = clock.stoppedAt !== null;
  const to = open && clock.playedAt !== null && !leaving ? 1 : 0;
  if (opening.to === to) return opening;
  const from = openness(opening, now);
  if (leaving) {
    const [start, end] = timing.outro;
    return { from, to, startsAt: Math.max(now, clock.stoppedAt + start * FRAME_MS), endsAt: Math.max(now, clock.stoppedAt + end * FRAME_MS) };
  }
  if (to === 0) return { from, to, startsAt: now, endsAt: now + CHANGE_MS };
  const [start, end] = timing.intro;
  const turn = clock.playedAt! + (start + index * timing.stagger) * FRAME_MS;
  return now <= turn ? { from, to, startsAt: turn, endsAt: turn + (end - start) * FRAME_MS } : { from, to, startsAt: now, endsAt: now + CHANGE_MS };
}
