/**
 * Pushes one basketball game from the running show server to the crew's live page. It only reads from the server.
 *
 *   LIVE_PUSH_URL=<url> LIVE_PUSH_TOKEN=<token> bun packages/live-view/src/main.ts --game=<GameId> [--server=ws://localhost:8975/rpc]
 *
 * The server adds `--supervised`: the tool then also ends when its stdin does, which is when the server dies.
 */

import { connect, type StatcrewFeed, watch } from '@dtv/api';
import { type basketball, GameId, indexWorld, PROGRAMS, resolveGame, SIDES, type World } from '@dtv/domain';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { createPusher } from './pusher';
import { createReporter, send, Target } from './send';
import { buildSnapshot, isBasketballView, type LiveSnapshot } from './snapshot';

const USAGE = 'usage: bun packages/live-view/src/main.ts --game=<GameId> [--server=ws://localhost:8975/rpc]\nLIVE_PUSH_URL and LIVE_PUSH_TOKEN come from the environment';

const Args = z.object({ game: GameId, server: z.string().default('ws://localhost:8975/rpc'), supervised: z.boolean().default(false) });

const log = (message: string) => console.log(`[${new Date().toLocaleTimeString()}] ${message}`);

const parsedArgs = Args.safeParse(parseArgs({ options: { game: { type: 'string' }, server: { type: 'string' }, supervised: { type: 'boolean' } }, strict: false }).values);
if (!parsedArgs.success) {
  console.error(`${z.prettifyError(parsedArgs.error)}\n${USAGE}`);
  process.exit(2);
}
const { game: gameId, server, supervised } = parsedArgs.data;

const missing = ['LIVE_PUSH_URL', 'LIVE_PUSH_TOKEN'].filter((name) => !process.env[name]);
if (missing.length) fail(`${missing.join(' and ')} must be set in the environment`);
const parsedTarget = Target.safeParse(process.env);
if (!parsedTarget.success) fail(z.prettifyError(parsedTarget.error));
const target = parsedTarget.data;

const { api } = connect({ url: server, client: 'live-view' });

/**
 * What each stream last said. A stream that drops forgets it: the state is stale while the server is away, and silence
 * lets the page say so where a heartbeat would hide it.
 */
let world: World | undefined;
let live: basketball.BasketballLive | undefined;
let statcrew: StatcrewFeed | undefined;

const warned = new Set<string>();
function warnOnce(message: string) {
  if (!warned.has(message)) log(message);
  warned.add(message);
}

/** The game as of `now`, or null while a stream has yet to answer or the game is gone from the data. */
function snapshotAt(now: number): LiveSnapshot | null {
  if (!world || !live || !statcrew) return null;
  const view = resolveGame(world, gameId);
  if (!view || !isBasketballView(view)) {
    warnOnce(`game ${gameId} is gone from the server's data; not pushing`);
    return null;
  }
  for (const side of SIDES) {
    const { school } = view.sides[side];
    if (!school.espnId) warnOnce(`${school.name} has no ESPN id, so the page has no season data for it; set it on the data page`);
  }
  const { game } = view;
  const rosters = { away: world.roster(game.awayTeamId, game.seasonId), home: world.roster(game.homeTeamId, game.seasonId) };
  return buildSnapshot(view, rosters, live, statcrew, now);
}

const report = createReporter(target.host, log);
const pusher = createPusher(async (signal) => {
  const snapshot = snapshotAt(Date.now());
  if (!snapshot) return true;
  const result = await send(target, snapshot, signal);
  if (!signal.aborted) report(result);
  return result.ok;
});

let lastSeen = '';
/** Most of what the streams bring is other games' data or a StatCrew log line, so this compares what would be sent. */
function refresh() {
  const snapshot = snapshotAt(0);
  if (!snapshot) return;
  const seen = JSON.stringify(snapshot);
  if (seen === lastSeen) return;
  lastSeen = seen;
  pusher.changed();
}

function shutdown() {
  pusher.stop();
  log('stopped');
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, shutdown);
// The server stops a feed with a `stop` line on stdin: Windows has no SIGINT to send a child.
process.stdin.on('data', (chunk) => /^stop\r?$/m.test(String(chunk)) && shutdown());
// A crashed server sends no `stop`, and the server that replaces it cannot stop a feed it did not start.
if (supervised) process.stdin.on('end', shutdown);

let away = false;
const firstWorld = Promise.withResolvers<void>();
void watch(
  (signal) => api.data.watch(undefined, { signal }),
  (snapshot) => {
    world = indexWorld(snapshot);
    firstWorld.resolve();
    refresh();
  },
  {
    onStatus: (status) => {
      if ((status === 'reconnecting') === away) return;
      away = !away;
      log(away ? `server ${server} unreachable, reconnecting` : `reconnected to ${server}`);
      if (!away) return;
      world = undefined;
      lastSeen = '';
    },
  },
);
await firstWorld.promise;

const view = resolveGame(world!, gameId);
if (!view) fail(`game ${gameId} is not in the server's data`);
if (!isBasketballView(view)) fail(`game ${gameId} is ${PROGRAMS[view.program].sport}, not basketball`);
log(`pushing ${view.sides.away.team.id} at ${view.sides.home.team.id} to ${target.host}`);

void watch(
  (signal) => api.game.watch({ game: gameId }, { signal }),
  (value) => {
    if (value.sport !== 'basketball') return;
    live = value;
    refresh();
  },
  { onStatus: (status) => status === 'reconnecting' && (live = undefined) },
);
void watch(
  (signal) => api.tools.statcrew.watch(undefined, { signal }),
  (feed) => {
    statcrew = feed;
    refresh();
  },
  { onStatus: (status) => status === 'reconnecting' && (statcrew = undefined) },
);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
