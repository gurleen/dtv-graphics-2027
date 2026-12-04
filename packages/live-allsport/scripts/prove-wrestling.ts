/**
 * End to end for a wrestling dual: a real server on a scratch database, the feed tool reading a pseudo-terminal that plays a
 * wrestling console (a frame every half second, the clock and the advantage time in alternate frames, as the real one
 * does), and `game.watch` read back as the console runs a bout clock, scores, and has each wrestler on top in turn.
 * Exits 1 on a failure.
 *
 *   bun packages/live-allsport/scripts/prove-wrestling.ts
 */

import { type GameId, type GameLive, PROGRAMS, resolveGame, SourceId, type Side, wrestling } from '@dtv/domain';
import { strict as assert } from 'node:assert';
import { encodeCgMessage } from '../src/cg';
import { wrestlingCgText } from '../src/wrestling-cg';
import { type Api, createHarness, log } from './harness';

const PORT = 8995;
const harness = createHarness(PORT);
const OPERATOR = wrestling.OPERATOR;
const FRAME_MS = 500;
/** How far the server's riding time may sit from the console's true advantage: the display's whole seconds plus the write delay. */
const RIDING_SLACK_MS = 1500;

const until = (game: GameId, api: Api, what: string, ok: (live: wrestling.WrestlingLive) => boolean, withinMs?: number) =>
  harness.until(api, game, what, (live: GameLive): live is wrestling.WrestlingLive => live.sport === 'wrestling', ok, withinMs);

const fmt = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

/** The console: its true state, advanced by wall time, and the frames it shows of it. */
function playConsole(send: (bytes: Uint8Array) => void) {
  const state = { remaining: wrestling.PERIOD_MS[1] as number, running: false, net: 0, top: null as Side | null, home: 0, away: 0, period: 1 };
  let last = Date.now();
  let frame = 0;
  let clockText = fmt(state.remaining);
  let advantageText = '0:00';
  let mark = ' ';
  const tick = () => {
    const now = Date.now();
    const dt = now - last;
    last = now;
    if (state.running) {
      state.remaining = Math.max(0, state.remaining - dt);
      state.net += state.top === 'home' ? dt : state.top === 'away' ? -dt : 0;
    }
    if (frame++ % 2 === 0) clockText = fmt(state.remaining);
    else {
      advantageText = fmt(Math.abs(state.net));
      mark = state.net > 0 ? '<' : state.net < 0 ? '>' : mark;
    }
    send(
      encodeCgMessage(
        wrestlingCgText({
          clock: clockText,
          clockStopped: state.running ? ' ' : 's',
          scoreHome: String(state.home),
          scoreAway: String(state.away),
          period: String(state.period),
          advantage: advantageText,
          advantageHome: mark === '<' ? '<' : ' ',
          advantageAway: mark === '>' ? '>' : ' ',
        }),
      ),
    );
  };
  const timer = setInterval(tick, FRAME_MS);
  tick();
  return { state, stop: () => clearInterval(timer) };
}

/** The server's riding time as a signed number, home positive, as `wrestling.ridingAt` reads it now. */
function servedNet(live: wrestling.WrestlingLive, weight: wrestling.Weight) {
  const { leader, ms } = wrestling.ridingAt(live, weight, Date.now());
  return leader === 'home' ? ms : leader === 'away' ? -ms : 0;
}

async function main() {
  const { api, close, world } = await harness.startServer();

  const game = world.all('game').find((each) => resolveGame(world, each.id) && PROGRAMS[each.program].sport === 'wrestling');
  assert(game, 'a seeded wrestling game');
  const WEIGHT = '125';
  log(`game ${game.id}`);

  await api.game.apply({ sport: 'wrestling', gameId: game.id, source: OPERATOR, commands: [{ type: 'startWeight', weight: WEIGHT }, { type: 'current', weight: WEIGHT }, { type: 'phase', phase: 'live' }] });

  const fake = await harness.openConsole();
  const { tool, output } = harness.startTool([`--port=${fake.path}`, `--game=${game.id}`]);
  const console_ = playConsole((bytes) => fake.sendBytes(bytes));

  await until(game.id, api, 'the handover', (live) => live.authority.clock === 'allsport' && live.authority.score === 'allsport' && live.authority.riding === 'allsport');
  log('clock, score and riding handed to allsport');

  const stopped = await until(game.id, api, 'the first screen', (live) => live.clock.remainingMs === 180_000 && live.period === 1 && live.bouts[WEIGHT].riding.top === null);
  assert.equal(stopped.clock.running, false);
  assert.equal(stopped.phase, 'live', 'the feed leaves the phase to the operator');
  log('first screen: bout clock 3:00 stopped, period 1');

  console_.state.home = 2;
  console_.state.away = 1;
  const scored = await until(game.id, api, 'the bout score', (live) => live.bouts[WEIGHT].score.home === 2);
  assert.deepEqual(scored.bouts[WEIGHT].score, { away: 1, home: 2 });
  log('bout score 2-1 on the scoreboard');

  console_.state.running = true;
  const running = await until(game.id, api, 'the clock running', (live) => live.clock.running);
  assert(running.clock.running && !running.bouts[WEIGHT].started, 'the console’s clock leaves the bug up next: only the operator starts a bout');
  const clockLive = async () => {
    const live = await until(game.id, api, 'a read', () => true);
    return wrestling.remainingAt(live.clock, Date.now());
  };
  await Bun.sleep(1500);
  assert(Math.abs((await clockLive()) - console_.state.remaining) <= 1500, `the bout clock tracks the console: ${await clockLive()} against ${console_.state.remaining}`);
  log('bout clock runs on the server and matches the console');

  const track = async (what: string, leader: Side | null) => {
    const live = await until(game.id, api, what, () => true);
    const served = servedNet(live, WEIGHT);
    const gap = Math.abs(served - console_.state.net);
    assert(gap <= RIDING_SLACK_MS, `${what}: server riding ${served} ms against the console's ${Math.round(console_.state.net)} ms`);
    log(`${what}: server ${(served / 1000).toFixed(1)} s, console ${(console_.state.net / 1000).toFixed(1)} s, leader ${wrestling.ridingAt(live, WEIGHT, Date.now()).leader ?? 'none'}${leader ? ` (expected ${leader})` : ''}`);
  };

  console_.state.top = 'home';
  await until(game.id, api, 'home on top', (live) => live.bouts[WEIGHT].riding.top === 'home', 6000);
  await Bun.sleep(3500);
  await track('home on top', 'home');
  assert.equal(wrestling.ridingAt(await until(game.id, api, 'a read', () => true), WEIGHT, Date.now()).leader, 'home');

  console_.state.top = 'away';
  await until(game.id, api, 'guest on top', (live) => live.bouts[WEIGHT].riding.top === 'away', 6000);
  await Bun.sleep(1500);
  await track('guest on top', null);
  // Guest wears the home lead down and passes it: about 3.5 s home, 5 s guest.
  await Bun.sleep(2500);
  const crossed = await until(game.id, api, 'guest ahead', (live) => wrestling.ridingAt(live, WEIGHT, Date.now()).leader === 'away', 6000);
  await track('guest ahead', 'away');
  assert(crossed.clock.running);

  console_.state.running = false;
  await until(game.id, api, 'the stop', (live) => !live.clock.running);
  await Bun.sleep(2500);
  const afterStop = await until(game.id, api, 'a read', () => true);
  assert.equal(afterStop.bouts[WEIGHT].riding.top, null, 'nobody is on top once the clock has stopped');
  assert(Math.abs(afterStop.clock.remainingMs - console_.state.remaining) <= 1000, 'the stopped clock matches the console');
  const net = servedNet(afterStop, WEIGHT);
  assert(Math.abs(net - console_.state.net) <= 1000, `stopped: server riding ${net} ms against ${Math.round(console_.state.net)} ms`);
  await Bun.sleep(2000);
  assert.equal(servedNet(await until(game.id, api, 'a read', () => true), WEIGHT), net, 'a stopped clock leaves riding time where it was');
  log(`stopped at ${fmt(afterStop.clock.remainingMs)}, riding ${(net / 1000).toFixed(1)} s`);

  console_.state.period = 4;
  assert.equal((await until(game.id, api, 'overtime', (live) => live.period === 'sv')).period, 'sv');
  log('console period 4 reads as sudden victory (a guess)');

  console_.stop();
  tool.kill('SIGINT');
  const code = await tool.exited;
  const after = await until(game.id, api, 'authority handed back', (live) => live.authority.clock === OPERATOR && live.authority.score === OPERATOR && live.authority.riding === OPERATOR);
  assert.equal(code, 0, 'the tool exits 0 on SIGINT');
  assert.equal(after.bouts[WEIGHT].score.home, 2, 'handing back keeps the data');
  log(`after SIGINT: authority ${JSON.stringify(after.authority)}`);

  await Bun.sleep(100);
  console.log(output.map((line) => `  tool> ${line}`).join('\n'));
  assert(output.some((line) => /clock started at \d:\d\d/.test(line)), 'the clock start is logged');
  assert(output.some((line) => line.includes('home on top')) && output.some((line) => line.includes('away on top')), 'who is on top is logged');
  assert.equal(output.filter((line) => line.includes('clock started')).length, 1, 'one line per start, not per tick');
  close();
}

await harness.run(main);
