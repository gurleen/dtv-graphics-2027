/**
 * The show server as a function: one port, one writer of the SQLite file. `main.ts` runs it from a checkout and
 * `apps/desktop` runs it inside the installed app; each says where its files are and how to start a feed tool.
 *
 *   /                   the controller: the show (#/show), data (#/data) and tools (#/tools) pages
 *   /status             a plain status page
 *   /rpc                the oRPC WebSocket
 *   /renderer           the page OBS loads; it draws program
 *   /renderer/out-of-town  the Out of Town full screen, always up, as an OBS source of its own
 *   /riv/<stem>.riv     the signed scenes (`bun run riv:build`)
 *   /assets/...         images and fonts
 *   /streams/...        the out of town games' HLS streams, relayed
 *   /headshots/...      <espnId>/<program>/<jersey>.png, cached from the R2 bucket
 *
 * `DTV_HEADSHOT_ORIGIN` overrides the bucket's public URL, and `DTV_ESPN_ORIGIN` the host of the out of town scores.
 * `LIVE_PUSH_URL` and `LIVE_PUSH_TOKEN` are where the live view feed pushes until an operator saves that on the Tools page.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { backup, type Db, migrate, openDb, seed } from '@dtv/db';
import controllerPage from '@dtv/controller';
import type { GameId } from '@dtv/domain';
import { GRAPHICS } from '@dtv/graphics';
import rendererPage from '@dtv/renderer-page';
import { type AppControl, createAppService } from './app';
import { rpcWebSocket } from './router';
import { headshotHandler } from './headshots';
import { createFeedSupervisor } from './feed-supervisor';
import { type Feeds, feedDrives, portExists, serialPorts } from './feeds';
import { createLiveTarget } from './live-target';
import { createOutOfTown } from './out-of-town';
import { createStore, systemClock } from './store';
import { holdStreams } from './stream-hold';
import { streamRelay } from './stream-relay';

const HEADSHOT_ORIGIN = 'https://pub-64b137d0bba74538ba1be1f9a07df1ce.r2.dev';

export type { AppControl };

/** A feed tool, by the name of its package: `packages/live-<tool>`. */
export type FeedTool = 'statcrew' | 'allsport' | 'view';

export interface ServeOptions {
  readonly port: number;
  /** The SQLite file and the folder its backups go in. */
  readonly db: { readonly path: string; readonly backups: string };
  /** The folder of images and fonts, and the folder of signed scenes. */
  readonly assets: string;
  readonly riv: string;
  readonly headshotCache: string;
  /** The file that keeps where the live view feed pushes, with its key. */
  readonly liveTarget: string;
  /** The file that keeps the out of town games' stream links. */
  readonly outOfTown: string;
  /** Seeds the database from this folder before serving. */
  readonly seed?: string;
  /** The argv that runs a feed tool with `args`. */
  readonly feedCommand: (tool: FeedTool, args: readonly string[]) => string[];
  /** The installed app's updater; absent when the server runs from a checkout. */
  readonly app?: AppControl;
}

export interface RunningServer {
  readonly port: number;
  /**
   * Stops the feeds, which hand their fields back, then the socket, and closes the database after a backup named for
   * `reason`, whose path it returns.
   */
  stop(reason?: string): Promise<string>;
}

const escape = (text: string) => text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

/** The file under `dir` that `path` names, or null for a path that leaves it. */
function fileUnder(dir: string, path: string): ReturnType<typeof Bun.file> | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  const file = resolve(dir, `.${sep}${decoded}`);
  return file.startsWith(dir + sep) ? Bun.file(file) : null;
}

/** Serves `/<prefix>/...` from `dir`; a missing file or a path out of `dir` is a 404. */
const staticFiles = (prefix: string, dir: string) => async (request: Request) => {
  const file = fileUnder(dir, new URL(request.url).pathname.slice(prefix.length + 2));
  if (!file || !(await file.exists())) return new Response('Not found', { status: 404 });
  return new Response(file, { headers: { 'cache-control': 'no-cache' } });
};

export async function serve(options: ServeOptions): Promise<RunningServer> {
  mkdirSync(dirname(options.db.path), { recursive: true });
  for (const dir of [options.assets, options.riv]) {
    if (!existsSync(dir)) throw new Error(`${dir} is missing, so no graphic could draw`);
  }
  const db = openDb(options.db.path);
  try {
    return await serveDb(db, options);
  } catch (error) {
    // Windows cannot replace a file that is open, and a failed start may be followed by a restore.
    db.sqlite.close();
    throw error;
  }
}

async function serveDb(db: Db, options: ServeOptions): Promise<RunningServer> {
  const migration = migrate(db, { backupDir: options.db.backups });
  if (migration.created.length || migration.rebuilt.length) {
    console.info(`migrate: created ${migration.created.length} tables, rebuilt ${migration.rebuilt.length}`);
  }
  if (options.seed) {
    const report = await seed(db, { dir: options.seed });
    console.info(`seed: inserted ${report.inserted} rows, ${report.liveInserted} live states; revision ${report.revision}`);
  }

  const store = createStore({ db, registry: GRAPHICS, clock: systemClock, backupDir: options.db.backups });

  const drives = (feed: Parameters<typeof feedDrives>[1], id: GameId) => feedDrives(store.world(), feed, id);
  const serverUrl = `--server=ws://localhost:${options.port}/rpc`;

  const liveTarget = createLiveTarget({
    file: options.liveTarget,
    env: process.env,
    changed: async () => {
      const { state, game } = feeds.liveview.feed();
      if (state !== 'running' || !game) return;
      await feeds.liveview.stop();
      await feeds.liveview.start({ game });
    },
  });

  const feeds: Feeds = {
    liveTarget,
    statcrew: createFeedSupervisor({
      inputs: ['file', 'game'],
      command: ({ file, game }) => options.feedCommand('statcrew', [`--file=${file}`, `--game=${game}`, serverUrl]),
      validate: async ({ file, game }) => {
        if (!drives('statcrew', game)) return 'no-game';
        return (await Bun.file(file).exists()) ? null : 'no-file';
      },
    }),
    allsport: createFeedSupervisor({
      inputs: ['port', 'game', 'score'],
      command: ({ port, game, score }) => options.feedCommand('allsport', [`--port=${port}`, `--game=${game}`, `--score=${score}`, serverUrl]),
      validate: ({ port, game }) => {
        if (!drives('allsport', game)) return 'no-game';
        return portExists(port) ? null : 'no-port';
      },
    }),
    liveview: createFeedSupervisor({
      inputs: ['game'],
      command: ({ game }) => options.feedCommand('view', [`--game=${game}`, '--supervised', serverUrl]),
      env: () => liveTarget.env() ?? {},
      validate: ({ game }) => {
        if (!drives('liveview', game)) return 'no-game';
        return liveTarget.env() ? null : 'not-configured';
      },
    }),
    ports: serialPorts,
  };

  const app = createAppService({ feeds, store, ...(options.app ? { control: options.app } : {}) });

  const outOfTown = createOutOfTown({
    file: options.outOfTown,
    world: store.world,
    activeGame: store.activeGame,
    clock: systemClock,
    publish: store.setOutOfTown,
    ...(process.env.DTV_ESPN_ORIGIN ? { origin: process.env.DTV_ESPN_ORIGIN } : {}),
  });
  store.onChange(['data', 'show'], outOfTown.follow);
  const relay = streamRelay({ key: outOfTown.relayKey, find: outOfTown.linkOf, opened: outOfTown.openedOf, keep: outOfTown.keepOpened });
  const held = holdStreams(relay, outOfTown.openedOf);
  const holdLinks = () => held.follow(outOfTown.links());
  store.onChange(['outOfTown'], holdLinks);
  holdLinks();

  const statusPage = () => {
    const status = store.status();
    const rows = [
      ['Database', options.db.path],
      ['Revision', String(status.revision)],
      ['Active game', status.gameId ?? 'none'],
      ['Operators', status.operators.join(', ') || 'none'],
      ['Open streams', String(status.streams)],
    ];
    const table = rows.map(([name, value]) => `<tr><th>${escape(name!)}</th><td>${escape(value!)}</td></tr>`).join('');
    return new Response(`<!doctype html><meta charset="utf-8"><title>DTV server</title><h1>DTV server</h1><table>${table}</table>`, {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  };

  const server = Bun.serve({
    port: options.port,
    // Hot reloading reloads every open page when this server restarts: each controller loses its
    // unsaved edits and every monitor and /renderer replays its intros. A restart must change nothing on screen.
    development: { hmr: false },
    routes: {
      '/': controllerPage,
      '/renderer': rendererPage,
      '/renderer/out-of-town': rendererPage,
      '/riv/*': staticFiles('riv', options.riv),
      '/assets/*': staticFiles('assets', options.assets),
      '/streams/*': (request, server) => {
        // A slow host may take longer to start a segment than Bun lets a request sit idle.
        server.timeout(request, 60);
        return relay.respond(request);
      },
      '/headshots/*': headshotHandler({
        cacheDir: options.headshotCache,
        origin: process.env.DTV_HEADSHOT_ORIGIN ?? HEADSHOT_ORIGIN,
        placeholder: Bun.file(join(options.assets, 'images/headshots/placeholder.png')),
      }),
    },
    fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === '/rpc') {
        if (server.upgrade(request, { data: { client: url.searchParams.get('client') ?? 'anonymous' } })) return;
        return new Response('Expected a WebSocket upgrade', { status: 426 });
      }
      if (url.pathname === '/status') return statusPage();
      return new Response('Not found', { status: 404 });
    },
    websocket: rpcWebSocket(store, feeds, app, outOfTown),
  });
  console.info(`dtv server on http://localhost:${server.port} with ${options.db.path}`);

  let stopping: Promise<string> | null = null;
  const stop = async (reason: string) => {
    // A feed hands its field groups back over this server's socket, so the feeds stop first.
    await Promise.all([feeds.statcrew.stop(), feeds.allsport.stop(), feeds.liveview.stop()]);
    held.close();
    outOfTown.close();
    store.close();
    void server.stop(true);
    const saved = backup(db, options.db.backups, reason);
    db.sqlite.close();
    return saved;
  };
  return { port: server.port!, stop: (reason = 'shutdown') => (stopping ??= stop(reason)) };
}
