/**
 * End to end: a real server on a scratch database, the feed tool reading a pseudo-terminal that plays an
 * AllSport console, and `game.watch` read back as the console starts the clock, scores and is unplugged.
 * Exits 1 on a failure.
 *
 *   bun packages/live-allsport/scripts/prove.ts
 */

import { basketball, type GameId, type GameLive, PROGRAMS, resolveGame } from '@dtv/domain';
import { strict as assert } from 'node:assert';
import { type Api, createHarness, log } from './harness';

const PORT = 8995;
const harness = createHarness(PORT);

const until = (game: GameId, api: Api, what: string, ok: (live: basketball.BasketballLive) => boolean, withinMs?: number) =>
  harness.until(api, game, what, (live: GameLive): live is basketball.BasketballLive => live.sport === 'basketball', ok, withinMs);

/** The game clock as `game.watch` shows it, projected to the moment of the read. */
const clockNow = (live: basketball.BasketballLive) => basketball.remainingAt(live.clock, Date.now());

async function main() {
  const { api, close, world } = await harness.startServer();

  const game = world.all('game').find((each) => resolveGame(world, each.id) && PROGRAMS[each.program].sport === 'basketball');
  assert(game, 'a seeded basketball game');
  log(`game ${game.id}`);

  const fake = await harness.openConsole();
  const { tool, output } = harness.startTool([`--port=${fake.path}`, `--game=${game.id}`, '--format=rtd']);

  await until(game.id, api, 'the handover', (live) => live.authority.clock === 'allsport' && live.authority.score === 'allsport');
  log('clock and score handed to allsport');

  const untouched = await until(game.id, api, 'a read', () => true);
  fake.send({ period: ' 2', clockMain: '14:30', clockTenths: '14:30', clockStopped: 's', scoreHome: '  41', scoreAway: '  38', timeoutsHome: ' 2', timeoutsAway: ' 3', shotClock: ' 24' });
  const stopped = await until(game.id, api, 'the first screen', (live) => live.score.home === 41 && live.shotClock !== null);
  assert.deepEqual(stopped.score, { away: 38, home: 41 });
  assert.deepEqual(stopped.timeouts, untouched.timeouts, 'the console\'s timeouts are not written: StatCrew owns them');
  assert.equal(stopped.period, 2);
  assert.deepEqual(stopped.clock, { running: false, remainingMs: 870_000 });
  assert.deepEqual(stopped.shotClock, { running: false, remainingMs: 24_000 });
  log(`first screen: period ${stopped.period}, clock 14:30 stopped, shot clock 24, score ${stopped.score.away}-${stopped.score.home}`);

  fake.send({ clockStopped: ' ', possessionHomeArrow: '<', bonusAwayDouble: '>' });
  const running = await until(game.id, api, 'the clock running', (live) => live.clock.running);
  assert.equal(running.phase, 'live', 'starting the clock sets the phase live');
  assert.equal(running.possession, 'home');
  assert.equal(running.bonus.away, untouched.bonus.away, 'the console\'s bonus is not written: StatCrew owns it');
  assert(running.shotClock?.running, 'the shot clock runs with the game clock');
  log('clock running, phase live, possession home; timeouts and bonus left alone');

  await Bun.sleep(1500);
  const projected = clockNow((await until(game.id, api, 'a read', () => true)));
  assert(Math.abs(projected - (870_000 - 1500)) < 1000, `the server runs the clock by itself: ${projected}`);
  log(`1.5 s later the server's clock reads ${(projected / 1000).toFixed(1)} s without a write per tick`);

  fake.send({ clockMain: '14:12', clockTenths: '14:12', clockStopped: 's', shotClock: ' 11', scoreHome: '  43' });
  const second = await until(game.id, api, 'the stop', (live) => !live.clock.running && live.score.home === 43);
  assert.deepEqual(second.clock, { running: false, remainingMs: 852_000 });
  assert.deepEqual(second.shotClock, { running: false, remainingMs: 11_000 });
  log('stopped at 14:12 with 11 on the shot clock, home 43');

  fake.send({ shotClock: '      ' });
  const blank = await until(game.id, api, 'the blank shot clock', (live) => live.shotClock === null);
  assert.equal(blank.shotClock, null);
  log('blank shot clock written as null');

  tool.kill('SIGINT');
  const code = await tool.exited;
  const after = await until(game.id, api, 'authority handed back', (live) => live.authority.clock === 'operator' && live.authority.score === 'operator');
  assert.equal(code, 0, 'the tool exits 0 on SIGINT');
  assert.equal(after.score.home, 43, 'handing back keeps the data');
  log(`after SIGINT: authority ${JSON.stringify(after.authority)}`);

  await Bun.sleep(100);
  console.log(output.map((line) => `  tool> ${line}`).join('\n'));
  assert(output.some((line) => line.includes('clock started at 14:30')), 'the clock start is logged');
  assert(output.some((line) => line.includes('clock stopped at 14:12')), 'the clock stop is logged');
  assert(output.filter((line) => line.includes('clock started')).length === 1, 'one line per start, not per tick');
  close();
}

await harness.run(main);
