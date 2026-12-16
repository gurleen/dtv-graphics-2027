/**
 * End to end: a real server on a scratch database, which starts the live view feed and the StatCrew feed as the Tools page
 * does, and a local receiver standing in for the live page. Never pushes anywhere else. Exits 1 on a failure.
 *
 *   bun packages/live-view/scripts/prove.ts
 */

import { connect, first } from '@dtv/api';
import { GameId, indexWorld, OPERATOR } from '@dtv/domain';
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serveReceiver, type Snapshot } from './receiver';

const ROOT = resolve(import.meta.dir, '../../..');
const PORT = 8995;
const TOKEN = 'prove-only-token';
const GAME = GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb');
const dir = mkdtempSync(join(tmpdir(), 'live-view-prove-'));
const file = join(dir, 'game.xml');
const log = (message: string) => console.log(`prove: ${message}`);

const received: { at: number; snapshot: Snapshot }[] = [];
const receive = (port: number) => serveReceiver({ port, token: TOKEN, accepted: (snapshot) => received.push({ at: Date.now(), snapshot }), log: (line) => log(`receiver ${line}`) });
let receiver = receive(0);
const receiverPort = receiver.port!;

const env: Record<string, string | undefined> = { ...process.env, DTV_DB: join(dir, 'dtv.sqlite'), PORT: String(PORT), LIVE_PUSH_URL: `http://localhost:${receiverPort}/api/push`, LIVE_PUSH_TOKEN: TOKEN };
const serve = (...flags: string[]) => Bun.spawn(['bun', 'apps/server/src/main.ts', ...flags], { cwd: ROOT, env, stdout: 'ignore', stderr: 'inherit' });
let server = serve('--seed');
const { api, close } = connect({ url: `ws://localhost:${PORT}/rpc`, client: 'prove' });

async function until<T>(what: string, read: () => T | undefined | false | Promise<T | undefined | false>, withinMs = 10_000): Promise<T> {
  const deadline = Date.now() + withinMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await Bun.sleep(25);
  }
}
const pushed = (what: string, ok: (snapshot: Snapshot) => boolean) => until(what, () => received.map((each) => each.snapshot).findLast(ok));
const feed = () => first((signal) => api.tools.liveview.watch(undefined, { signal }));
const logged = (what: string, text: string) => until(what, async () => (await feed()).log.some((line) => line.includes(text)));
const operator = (...commands: object[]) => api.game.apply({ sport: 'basketball', gameId: GAME, source: OPERATOR, commands: commands as never });
const score = (value: number) => operator({ type: 'score', side: 'home', value });

async function main() {
  const world = indexWorld(await until('the server', () => first((signal) => api.data.watch(undefined, { signal })).catch(() => undefined)));
  const reed = world.roster(world.get('game', GAME)!.homeTeamId, world.get('game', GAME)!.seasonId)[0]!;

  await api.tools.liveview.start({ game: GAME });
  const opening = await pushed('the first push', () => true);
  assert.equal(opening.game.id, GAME);
  assert(opening.teams.home.players.some((player) => player.id === reed.id), 'the home roster is listed');
  await logged('the first push in the log', `first push reached localhost:${receiverPort}`);

  await operator({ type: 'phase', phase: 'live' }, { type: 'clockSet', remainingMs: 600_000, running: true }, { type: 'score', side: 'home', value: 2 });
  const running = await pushed('the running clock', (snapshot) => snapshot.live.clock.running && snapshot.live.score.home === 2);
  assert(running.live.clock.running && running.sentAt - running.live.clock.since < 5_000, 'sentAt and the clock are on one time base');

  await Bun.sleep(600);
  const before = received.length;
  for (let value = 3; value <= 22; value++) await score(value);
  await pushed('the last of a burst', (snapshot) => snapshot.live.score.home === 22);
  assert(received.length - before <= 2, `a burst of 20 changes took ${received.length - before} pushes`);

  const play = `<plays><period number="1"><play vh="H" time="09:40" uni="${reed.jersey}" checkname="X" action="GOOD" type="3PTR" vscore="0" hscore="3"/></period></plays>`;
  writeFileSync(file, `<?xml version="1.0"?><bbgame><status period="1"/><team vh="V" id="SJU" name="SJU"/><team vh="H" id="DREX" name="DREX"><player uni="${reed.jersey}" name="X"><stats tp="3" fgm="1" fga="1" fgm3="1" fga3="1"/></player></team>${play}</bbgame>`);
  await api.tools.statcrew.start({ file, game: GAME });
  const withPlays = await pushed('the plays and the box score', (snapshot) => snapshot.plays.length === 1 && snapshot.live.players[reed.id]?.pts === 3);
  assert.deepEqual(withPlays.plays[0]!.score, { away: 0, home: 3 });
  await api.tools.statcrew.stop();

  await Bun.sleep(1_000);
  const quiet = received.length;
  await until('a heartbeat', () => received.length > quiet, 16_000);
  const gap = received.at(-1)!.at - received.at(-2)!.at;
  assert(gap > 9_500 && gap < 15_000, `the heartbeat came after ${gap} ms`);
  log(`heartbeat after ${gap} ms`);

  await receiver.stop(true);
  await score(30);
  await logged('the failure in the log', 'failed, retrying');
  receiver = receive(receiverPort);
  await pushed('the change made while the receiver was down', (snapshot) => snapshot.live.score.home === 30);
  await logged('the recovery in the log', 'recovered');

  const stopping = performance.now();
  assert.equal((await api.tools.liveview.stop()).state, 'stopped');
  assert(performance.now() - stopping < 2_000, 'the feed answers the stop line rather than being killed');
  const { log: lines } = await feed();
  console.log(lines.map((line) => `  feed> ${line}`).join('\n'));
  assert(!lines.join('\n').includes(TOKEN), 'the token is in no log line');
  const atStop = received.length;
  await score(31);
  await Bun.sleep(1_500);
  assert.equal(received.length, atStop, 'nothing is pushed after Stop');

  await api.tools.liveview.start({ game: GAME });
  await pushed('a push after a second start', (snapshot) => snapshot.live.score.home === 31);
  const feedPid = async () => (await Bun.$`pgrep -P ${server.pid}`.nothrow().text()).trim();
  const child = await feedPid();
  assert(child, 'the feed runs as a child of the server');
  const command = await Bun.$`ps -o command= -p ${child}`.text();
  assert(!command.includes(TOKEN), 'the token is not on argv');
  server.kill('SIGTERM');
  assert.equal(await server.exited, 0, 'the server shuts down cleanly with the feed running');
  assert.equal((await Bun.$`ps -p ${child}`.nothrow().quiet()).exitCode, 1, 'the feed ended with the server');

  server = serve();
  await until('the server again', () => feed().catch(() => undefined));
  await api.tools.liveview.start({ game: GAME });
  const orphan = await until('the feed under the next server', feedPid);
  server.kill('SIGKILL');
  await until('the feed to end with a killed server', async () => (await Bun.$`ps -p ${orphan}`.nothrow().quiet()).exitCode === 1);
  log('the feed ended with a killed server');

  server = serve();
  await until('the server again', () => feed().catch(() => undefined));
  const alone = received.length;
  const byHand = Bun.spawn(['bun', 'packages/live-view/src/main.ts', `--game=${GAME}`, `--server=ws://localhost:${PORT}/rpc`], { cwd: ROOT, env, stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' });
  await until('a push from a feed run by hand', () => received.length > alone);
  server.kill('SIGTERM');
  await server.exited;
  const away = received.length;
  await Bun.sleep(14_000);
  assert.equal(received.length, away, 'no heartbeat hides that the show server is away');
  server = serve();
  await until('a push once the server is back', () => received.length > away);
  byHand.kill('SIGINT');
  assert.equal(await byHand.exited, 0, 'SIGINT ends a feed run by hand');
  server.kill('SIGTERM');
  await server.exited;

  // Empty, not deleted: Bun would fill a deleted one in from the checkout's own .env.
  env.LIVE_PUSH_TOKEN = '';
  server = serve();
  await until('the server again', () => feed().catch(() => undefined));
  const refusal = await api.tools.liveview.start({ game: GAME }).then(() => null, (error: { code?: string; message?: string }) => error);
  assert.equal(refusal?.code, 'NOT_CONFIGURED');
  log(`refused without a token: ${refusal.message}`);
  close();
}

try {
  await main();
  log('PASS');
} catch (error) {
  console.error(error);
  log('FAIL');
  process.exitCode = 1;
} finally {
  server.kill();
  await server.exited;
  await receiver.stop(true);
  rmSync(dir, { recursive: true, force: true });
  process.exit(process.exitCode ?? 0);
}
