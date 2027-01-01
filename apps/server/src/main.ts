/**
 * The show server from a checkout: one process, one port, one writer of the SQLite file.
 *
 *   bun run start            serve data/db/dtv.sqlite on port 8975
 *   bun run dev              the same, restarting when a source file changes
 *   ... --seed               seed from data/seed before serving
 *
 * `PORT` and `DTV_DB` override the port and the database file. `serve.ts` lists the routes and the other variables.
 */

import { dirname, join, resolve } from 'node:path';
import { dbLocation } from '@dtv/db';
import { serve } from './serve';

const ROOT = resolve(import.meta.dir, '../../..');

const db = dbLocation();
const server = await serve({
  port: Number(process.env.PORT ?? 8975),
  db,
  assets: join(ROOT, 'assets'),
  riv: join(ROOT, 'build/riv'),
  headshotCache: join(ROOT, 'data/cache/headshots'),
  liveTarget: join(dirname(db.path), 'live-view.json'),
  outOfTown: join(dirname(db.path), 'out-of-town.json'),
  ...(process.argv.includes('--seed') ? { seed: join(ROOT, 'data/seed') } : {}),
  feedCommand: (tool, args) => [process.execPath, join(ROOT, `packages/live-${tool}/src/main.ts`), ...args],
});

const shutdown = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
