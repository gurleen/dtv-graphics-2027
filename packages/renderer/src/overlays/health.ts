/**
 * Whether a live stream has a picture worth showing, from how its clock moves. Pure: the stream pool samples a
 * <video> twice a second and asks.
 */

/** A stream that has not moved for this long has frozen, and its box goes back to the score. */
export const FROZEN_MS = 4000;
/** One that has not moved for this long is started again from scratch. */
export const LOST_MS = 15_000;
/** A stream must run this long before it shows, so one that stutters does not flash on and off. */
const STEADY_MS = 1000;

export interface Health {
  /** The video's own clock when last sampled, and when it last moved. */
  readonly time: number;
  readonly movedAt: number;
  /** Since when it has run without freezing; null while it is frozen or has never run. */
  readonly runningSince: number | null;
}

export const fresh = (now: number): Health => ({ time: -1, movedAt: now, runningSince: null });

export interface Sample {
  readonly now: number;
  /** `currentTime`. It jumps on a seek, which is movement too. */
  readonly time: number;
  /** The <video> holds a frame for where it is (`readyState` 2 or more). */
  readonly hasFrame: boolean;
}

export function sampled(health: Health, { now, time, hasFrame }: Sample): Health {
  // The first frame is a still until the clock moves from it.
  if (hasFrame && health.time < 0) return { ...health, time };
  if (hasFrame && time !== health.time) return { time, movedAt: now, runningSince: health.runningSince ?? now };
  return now - health.movedAt >= FROZEN_MS ? { ...health, runningSince: null } : health;
}

export const hasPicture = (health: Health, now: number): boolean => health.runningSince !== null && now - health.runningSince >= STEADY_MS;
export const isLost = (health: Health, now: number): boolean => now - health.movedAt >= LOST_MS;
