/** `world.json`: what the build script bakes in and the page runs a local show over. */

import type { EpochMs, GameId, GameLive, Sport, WorldSnapshot } from '@dtv/domain';

/** A demo game: its show's rundown holds one cue per graphic the site plays on it, from each entry's `demo`. */
export interface SiteGame {
  readonly gameId: GameId;
  readonly live: GameLive;
}

export interface SiteWorld {
  readonly snapshot: WorldSnapshot;
  /** One demo game per sport. A graphic plays on its sport's game; one for any sport plays on basketball's. */
  readonly games: Readonly<Record<Sport, SiteGame>>;
  readonly now: EpochMs;
}

/** The sport whose demo game a graphic plays on. */
export const siteSportOf = (entry: { readonly sport: Sport | null }): Sport => entry.sport ?? 'basketball';
