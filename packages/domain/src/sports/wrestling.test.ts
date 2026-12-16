import { describe, expect, test } from 'bun:test';
import { GameId, PlayerId, SourceId } from '../ids';
import { GameLive, SPORT_MODULES, wrestling } from './index';

const {
  airedScore, applyWrestling, boutOrder, boutElapsedMs, callsFor, dualScore, heldAt, initialWrestling, lastAiredAt, nextWeight, OPERATOR,
  proposeResult, resultCode, ridingAt, showingAired, statusLine, teamPoints, WEIGHTS,
} = wrestling;
type WrestlingLive = wrestling.WrestlingLive;
type WrestlingCommand = wrestling.WrestlingCommand;
type Result = wrestling.Result;

const NOW = 1_700_000_000_000;
const GAME = GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr');
const ALLSPORT = SourceId.parse('allsport');
const KESSLER = PlayerId.parse('lehigh-wr@2026-27/kessler-cole');

/** The 157 bout on the mat in call mode, AllSport holding the score and clock. */
const BASE: WrestlingLive = {
  ...initialWrestling(GAME, 'wr'),
  phase: 'live',
  startWeight: '133',
  current: '157',
  authority: { clock: ALLSPORT, score: ALLSPORT, riding: OPERATOR },
};

const run = (live: WrestlingLive, steps: readonly [WrestlingCommand, number?, SourceId?][]) =>
  steps.reduce((state, [command, at = NOW, source]) => {
    const group = { score: ALLSPORT, clock: ALLSPORT, clockSet: ALLSPORT, period: ALLSPORT }[command.type as string];
    const result = applyWrestling(state, command, { source: source ?? group ?? OPERATOR, now: at });
    if (!result.ok) throw new Error(`refused: ${result.group}`);
    return result.live;
  }, live);

const score = (side: 'away' | 'home', value: number): WrestlingCommand => ({ type: 'score', side, value });
const bout = (live: WrestlingLive) => live.bouts['157'];

describe('bout order', () => {
  test('runs in weight order from the start weight and wraps from 285 to 125', () => {
    expect(boutOrder('184')).toEqual(['184', '197', '285', '125', '133', '141', '149', '157', '165', '174']);
    expect(boutOrder('125')).toEqual([...WEIGHTS]);
  });

  test('the next bout follows the order, starts at the start weight, and ends after the last', () => {
    expect(nextWeight({ startWeight: '184', current: null })).toBe('184');
    expect(nextWeight({ startWeight: '184', current: '285' })).toBe('125');
    expect(nextWeight({ startWeight: '184', current: '174' })).toBeNull();
  });
});

describe('scoring modes', () => {
  test('direct airs a gain at once with no call', () => {
    const live = run({ ...BASE, scoring: { mode: 'direct', holdMs: 5000 } }, [[score('away', 3)]]);
    expect(airedScore(live, '157', NOW)).toEqual({ away: 3, home: 0 });
    expect(showingAired(live, NOW + 1000)).toMatchObject({ side: 'away', points: 3, call: null });
    expect(showingAired(live, NOW + 1200)).toBeNull();
  });

  test('call holds a gain off air until an operator calls it', () => {
    const held = run(BASE, [[score('away', 3)]]);
    expect(airedScore(held, '157', NOW + 1000)).toEqual({ away: 0, home: 0 });
    expect(heldAt(held, NOW + 1000)).toEqual([{ side: 'away', points: 3, at: NOW }]);
    const called = run(held, [[{ type: 'release', side: 'away', at: NOW, call: 'takedown' }, NOW + 1000]]);
    expect(airedScore(called, '157', NOW + 1000)).toEqual({ away: 3, home: 0 });
    expect(showingAired(called, NOW + 3000)).toEqual({ weight: '157', side: 'away', points: 3, call: 'takedown', at: NOW + 1000 });
    expect(showingAired(called, NOW + 3200)).toBeNull();
  });

  test('a release with no call airs it plain, and a resend finds nothing left', () => {
    const released = run(BASE, [[score('home', 1)], [{ type: 'release', side: 'home', at: NOW, call: null }, NOW + 500]]);
    expect(airedScore(released, '157', NOW + 500)).toEqual({ away: 0, home: 1 });
    expect(released.lastAired).toMatchObject({ call: null, points: 1 });
    expect(run(released, [[{ type: 'release', side: 'home', at: NOW, call: 'escape' }, NOW + 600]])).toEqual(released);
  });

  test('a held gain airs by itself when its hold runs out, with no command', () => {
    const held = run(BASE, [[score('away', 2)]]);
    expect(airedScore(held, '157', NOW + 4999)).toEqual({ away: 0, home: 0 });
    expect(airedScore(held, '157', NOW + 5000)).toEqual({ away: 2, home: 0 });
    expect(lastAiredAt(held, NOW + 5000)).toMatchObject({ side: 'away', points: 2, call: null, at: NOW + 5000 });
    expect(SPORT_MODULES.wrestling.nextChange(held, NOW)).toBe(NOW + 5000);
    // The next command banks it, and what airs does not change.
    const later = run(held, [[score('home', 1), NOW + 6000]]);
    expect(later.bouts['157'].held).toEqual([{ side: 'home', points: 1, at: NOW + 6000 }]);
    expect(airedScore(later, '157', NOW + 6000)).toEqual({ away: 2, home: 0 });
  });

  test('a score that goes down is a correction: it airs at once and drops what that side held', () => {
    const live = run(BASE, [[score('away', 3)], [score('home', 1)], [score('away', 2), NOW + 100]]);
    expect(bout(live).held).toEqual([{ side: 'home', points: 1, at: NOW }]);
    expect(airedScore(live, '157', NOW + 100)).toEqual({ away: 2, home: 0 });
  });

  test('switching to direct airs everything held', () => {
    const live = run(BASE, [[score('away', 3)], [score('home', 2)], [{ type: 'scoringMode', mode: 'direct' }, NOW + 100]]);
    expect(bout(live).held).toEqual([]);
    expect(airedScore(live, '157', NOW + 100)).toEqual({ away: 3, home: 2 });
    expect(live.scoring).toEqual({ mode: 'direct', holdMs: 5000 });
  });

  test('the calls offered for a gain come from the one table', () => {
    expect(callsFor(1)).toEqual(['escape', 'penalty', 'stalling', 'ridingTime']);
    expect(callsFor(2)).toEqual(['reversal', 'nearFall', 'penalty']);
    expect(callsFor(3)).toEqual(['takedown', 'nearFall']);
    expect(callsFor(4)).toEqual(['nearFall']);
    expect(callsFor(5)).toEqual([]);
  });

  test('a feed may not name a move, and an operator may not write the score the feed holds', () => {
    expect(applyWrestling(BASE, { type: 'release', side: 'away', at: NOW, call: null }, { source: ALLSPORT, now: NOW })).toEqual({ ok: false, reason: 'not-authority', group: 'operator' });
    expect(applyWrestling(BASE, score('away', 2), { source: OPERATOR, now: NOW })).toEqual({ ok: false, reason: 'not-authority', group: 'score' });
  });

  test('a finished bout ignores the scoreboard resetting for the next one', () => {
    const result: Result = { type: 'decision', winner: 'away', score: { away: 8, home: 5 } };
    const done = run(BASE, [[score('away', 8)], [{ type: 'result', weight: '157', result }]]);
    expect(run(done, [[score('away', 0)]]).bouts['157'].score.away).toBe(8);
  });
});

describe('results and the dual score', () => {
  const decision = (away: number, home: number): Result => ({ type: 'decision', winner: away > home ? 'away' : 'home', score: { away, home } });

  test.each([
    [7, 0, 'DEC 7-0', 3],
    [8, 0, 'MD 8-0', 4],
    [14, 0, 'MD 14-0', 4],
    [15, 0, 'TF 15-0', 5],
    [4, 12, 'MD 12-4', 4],
  ])('a %i-%i decision is %s for %i team points', (away, home, code, points) => {
    expect(resultCode(decision(away, home))).toBe(code);
    expect(teamPoints(decision(away, home))).toBe(points);
  });

  test('a fall shows its match time; forfeit, default and disqualification are six', () => {
    expect(resultCode({ type: 'fall', winner: 'away', atMs: 252_000 })).toBe('FALL 4:12');
    expect(teamPoints({ type: 'fall', winner: 'away', atMs: 252_000 })).toBe(6);
    expect([teamPoints({ type: 'forfeit', winner: 'home' }), teamPoints({ type: 'default', winner: 'home' }), teamPoints({ type: 'disqualification', winner: 'home' })]).toEqual([6, 6, 6]);
  });

  test('a decision whose winner trails does not parse', () => {
    expect(wrestling.Result.safeParse({ type: 'decision', winner: 'away', score: { away: 3, home: 5 } }).success).toBe(false);
  });

  test('the proposal reads the aired score, not the scoreboard, and is null while level', () => {
    const live = run(BASE, [[score('away', 9)], [{ type: 'release', side: 'away', at: NOW, call: null }], [score('home', 1), NOW + 100]]);
    expect(proposeResult(live, '157', NOW + 100)).toEqual({ type: 'decision', winner: 'away', score: { away: 9, home: 0 } });
    expect(proposeResult(BASE, '157', NOW)).toBeNull();
  });

  test('the dual score sums confirmed results less deductions', () => {
    const live = run(BASE, [
      [{ type: 'result', weight: '133', result: decision(12, 3) }],
      [{ type: 'result', weight: '141', result: decision(1, 4) }],
      [{ type: 'result', weight: '149', result: { type: 'fall', winner: 'away', atMs: 252_000 } }],
      [{ type: 'deduction', side: 'away', points: 1 }],
    ]);
    expect(dualScore(live)).toEqual({ away: 4 + 6 - 1, home: 3 });
    expect(statusLine(live)).toBe('After 149');
    expect(dualScore(run(live, [[{ type: 'result', weight: '149', result: null }]]))).toEqual({ away: 3, home: 3 });
  });
});

describe('riding time', () => {
  test('accrues to whoever is on top only while the clock runs', () => {
    const top = run(BASE, [[{ type: 'top', side: 'home' }]]);
    expect(ridingAt(top, '157', NOW + 10_000)).toEqual({ leader: null, ms: 0 });
    const running = run(top, [[{ type: 'clock', action: 'start' }, NOW + 10_000]]);
    expect(ridingAt(running, '157', NOW + 40_000)).toEqual({ leader: 'home', ms: 30_000 });
    const stopped = run(running, [[{ type: 'clock', action: 'stop' }, NOW + 40_000]]);
    expect(ridingAt(stopped, '157', NOW + 90_000)).toEqual({ leader: 'home', ms: 30_000 });
    const swapped = run(stopped, [[{ type: 'top', side: 'away' }, NOW + 90_000], [{ type: 'clock', action: 'start' }, NOW + 100_000]]);
    expect(ridingAt(swapped, '157', NOW + 110_000)).toEqual({ leader: 'home', ms: 20_000 });
    expect(boutElapsedMs(swapped, NOW + 110_000)).toBe(40_000);
  });

  test('stops at the end of the period with the clock', () => {
    const live = run({ ...BASE, clock: { running: false, remainingMs: 5_000 } }, [[{ type: 'top', side: 'away' }], [{ type: 'clock', action: 'start' }]]);
    expect(ridingAt(live, '157', NOW + 60_000)).toEqual({ leader: 'away', ms: 5_000 });
  });

  test('earns its point from a full minute of advantage', () => {
    const live = run(BASE, [[{ type: 'top', side: 'home' }], [{ type: 'clock', action: 'start' }]]);
    expect(wrestling.ridingPointAt(live, '157', NOW + 59_999)).toBeNull();
    expect(wrestling.ridingPointAt(live, '157', NOW + 60_000)).toBe('home');
  });

  test('is secured once the other wrestler could not ride it back under a minute in the regulation left', () => {
    const third = run(BASE, [[{ type: 'period', period: 3 }], [{ type: 'clockSet', remainingMs: 40_000, running: false }], [{ type: 'riding', ms: { away: 0, home: 95_000 } }]]);
    expect(wrestling.ridingPointAt(third, '157', NOW)).toBe('home');
    expect(wrestling.ridingSecuredAt(third, '157', NOW)).toBeNull();
    expect(wrestling.ridingSecuredAt(run(third, [[{ type: 'clockSet', remainingMs: 35_000, running: false }]]), '157', NOW)).toBe('home');
    const second = run(third, [[{ type: 'period', period: 2 }], [{ type: 'clockSet', remainingMs: 1_000, running: false }]]);
    expect(wrestling.ridingSecuredAt(second, '157', NOW)).toBeNull();
    const overtime = run(third, [[{ type: 'period', period: 'sv' }], [{ type: 'clockSet', remainingMs: 60_000, running: false }]]);
    expect(wrestling.ridingSecuredAt(overtime, '157', NOW)).toBe('home');
  });
});

describe('the bout on the mat', () => {
  test('moving on airs what the last bout held and leaves its riding banked', () => {
    const live = run(BASE, [
      [{ type: 'top', side: 'away' }],
      [{ type: 'clock', action: 'start' }],
      [score('away', 2), NOW + 3000],
      [{ type: 'current', weight: '165' }, NOW + 4000],
    ]);
    expect(live.bouts['157'].held).toEqual([]);
    expect(live.bouts['157'].riding).toEqual({ ms: { away: 4000, home: 0 }, top: null, mark: null });
    expect(airedScore(live, '157', NOW + 4000)).toEqual({ away: 2, home: 0 });
    expect(wrestling.boutStage(live.bouts['165'])).toBe('upNext');
  });

  test('a bout stays up next through clock starts and scores until the operator starts it, and can go back', () => {
    const scored = run(BASE, [[{ type: 'clock', action: 'start' }], [{ type: 'clockSet', remainingMs: 170_000, running: true }], [score('home', 2)]]);
    expect(wrestling.boutStage(scored.bouts['157'])).toBe('upNext');
    const started = run(scored, [[{ type: 'started', started: true }]]);
    expect(wrestling.boutStage(started.bouts['157'])).toBe('live');
    expect(wrestling.boutStage(run(started, [[{ type: 'started', started: false }]]).bouts['157'])).toBe('upNext');
    expect(applyWrestling(scored, { type: 'started', started: true }, { source: ALLSPORT, now: NOW })).toMatchObject({ ok: false, reason: 'not-authority' });
  });

  test('the lineup names a wrestler for one side of one weight', () => {
    const live = run(BASE, [[{ type: 'lineup', weight: '157', side: 'away', player: KESSLER }]]);
    expect(live.bouts['157'].away).toBe(KESSLER);
    expect(SPORT_MODULES.wrestling.players({ type: 'lineup', weight: '157', side: 'away', player: KESSLER })).toEqual([{ player: KESSLER, side: 'away' }]);
  });

  test('the status line reads the dual', () => {
    expect(statusLine({ ...BASE, current: null })).toBe('Starts at 133');
    expect(statusLine(run(BASE, [[{ type: 'clock', action: 'start' }]]))).toBe('Starts at 157');
    expect(statusLine(run(BASE, [[{ type: 'started', started: true }]]))).toBe('157 1st');
    expect(statusLine({ ...BASE, phase: 'final' })).toBe('Final');
  });
});

test('a wrestling live state round-trips through GameLive', () => {
  const live = run(BASE, [[score('away', 3)], [{ type: 'top', side: 'home' }]]);
  expect(GameLive.parse(JSON.parse(JSON.stringify(live)))).toEqual(live);
});
