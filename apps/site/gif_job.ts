import type { SiteWorld } from './world';

/** What `scripts/gif.ts` asks its page to play. */
export interface GifJob {
  readonly graphic: string;
  /** A scorebug on air throughout, or null. */
  readonly beside: string | null;
  readonly fps: number;
  /** The most the GIF is wide, in pixels. */
  readonly width: number;
  /** Seconds each step stays up, and seconds of empty frame at the end. */
  readonly hold: number;
  readonly tail: number;
  /** The whole 1920 x 1080 frame instead of the box the graphic draws in. */
  readonly full: boolean;
  readonly background: string;
  readonly world: SiteWorld;
}
