/** The World the site and the GIF tool play: the seed, with a demo game per sport whose rundown has a cue per graphic. */

import { join, resolve } from 'node:path';
import { loadLive, loadSnapshot, migrate, openDb, seed } from '@dtv/db';
import { Cue, type CueId, type EntityOf, GameId, type Sport } from '@dtv/domain';
import { GRAPHICS, parseCue } from '@dtv/graphics';
import { demoDual } from '@dtv/wrestling-v2';
import { type SiteGame, type SiteWorld, siteSportOf } from '../world';

const ROOT = resolve(import.meta.dir, '../../..');

const GAMES = {
  basketball: GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb'),
  wrestling: GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr'),
} as const satisfies Record<Sport, GameId>;
const NOW = Date.parse('2026-11-08T21:00:00Z');

function fail(message: string): never {
  throw new Error(message);
}

const cueFor = (id: string): CueId => Cue.shape.id.parse(id.slice(id.indexOf('/') + 1));
const rundownOf = (sport: Sport) =>
  Object.values(GRAPHICS)
    .filter((entry) => siteSportOf(entry) === sport)
    .map((entry) => {
      const parsed = parseCue(Cue.parse({ id: cueFor(entry.id), graphic: entry.id, params: entry.demo }));
      if (!parsed.ok) throw new Error(`The demo of ${entry.id} does not fit its params: ${parsed.error}`);
      return parsed.cue;
    });

export async function demoWorld(): Promise<SiteWorld> {
  const db = openDb(':memory:');
  migrate(db, { backupDir: '/dev/null' });
  await seed(db, { dir: join(ROOT, 'data/seed') });
  const seeded = loadSnapshot(db);
  const lives = loadLive(db);
  db.sqlite.close();

  const seededLive = (sport: Sport) => lives.get(GAMES[sport]) ?? fail(`The seed has no live state for ${GAMES[sport]}`);

  // The seed starts the dual before its first bout; the site plays it at the moment the wrestling scenes show.
  const seededDual = seededLive('wrestling');
  if (seededDual.sport !== 'wrestling') throw new Error(`${GAMES.wrestling} is not a wrestling dual`);
  const games: Record<Sport, SiteGame> = {
    basketball: { gameId: GAMES.basketball, live: seededLive('basketball') },
    wrestling: { gameId: GAMES.wrestling, live: demoDual(seededDual, NOW).between },
  };

  const demoShows: EntityOf<'show'>[] = (Object.keys(GAMES) as Sport[]).map((sport) => {
    const stored = seeded.entities.show.find((row) => row.id === GAMES[sport]);
    return { id: GAMES[sport], crew: stored?.crew ?? [], rundown: rundownOf(sport), customLines: [], officials: null };
  });
  const demoIds = new Set<string>(Object.values(GAMES));
  const snapshot = { ...seeded, entities: { ...seeded.entities, show: [...seeded.entities.show.filter((row) => !demoIds.has(row.id)), ...demoShows] } };
  return { snapshot, games, now: NOW };
}
