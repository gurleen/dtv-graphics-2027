import { describe, expect, test } from 'bun:test';
import { GameId, SourceId, wrestling } from '@dtv/domain';
import { NOTHING_WRESTLING_SENT, type WrestlingFeedGroup, type WrestlingSent, wrestlingCommandsFor } from './wrestling-commands';
import { createWrestlingCgBoard, type WrestlingBoard, wrestlingCgText } from './wrestling-cg';

const ALL: readonly WrestlingFeedGroup[] = ['clock', 'score', 'riding'];
const BLANK: WrestlingBoard = {
  clock: undefined,
  period: undefined,
  score: { away: undefined, home: undefined },
  teamScore: { away: undefined, home: undefined },
  advantage: undefined,
  blood: { away: undefined, home: undefined },
  injury: { away: undefined, home: undefined },
};

/** Feeds boards to the planner one after another, carrying `sent` forward. */
function session(groups: readonly WrestlingFeedGroup[] = ALL) {
  let sent: WrestlingSent = NOTHING_WRESTLING_SENT;
  return (board: Partial<WrestlingBoard>, now: number) => {
    const result = wrestlingCommandsFor({ ...BLANK, ...board }, sent, now, groups);
    sent = result.sent;
    return result.commands;
  };
}
const clock = (remainingMs: number, running: boolean) => ({ clock: { remainingMs, running, precisionMs: 1000 } });
const advantage = (ms: number, side: 'home' | 'away' | null, top: 'home' | 'away' | null) => ({ advantage: { ms, side, top } });

describe('the clock', () => {
  test('is written at a start and a stop, not every tick, and never with a phase', () => {
    const next = session(['clock']);
    expect(next(clock(180_000, true), 0)).toEqual([{ type: 'clockSet', remainingMs: 180_000, running: true }]);
    expect(next(clock(179_000, true), 1000)).toEqual([]);
    expect(next(clock(165_000, false), 15_000)).toEqual([{ type: 'clockSet', remainingMs: 165_000, running: false }]);
    expect(next(clock(165_000, false), 16_000)).toEqual([]);
  });
});

describe('the period', () => {
  test.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 'sv'],
    [5, 'tb1'],
    [6, 'tb2'],
  ] as const)('console period %i is %p', (number, period) => {
    expect(session(['clock'])({ period: number }, 0)).toEqual([{ type: 'period', period }]);
  });

  test('an unknown number is left alone, and a repeat is not rewritten', () => {
    const next = session(['clock']);
    expect(next({ period: 9 }, 0)).toEqual([]);
    expect(next({ period: 2 }, 0)).toHaveLength(1);
    expect(next({ period: 2 }, 1000)).toEqual([]);
  });
});

describe('the bout score', () => {
  test('is written per side only with the score group, and not repeated', () => {
    const board = { score: { home: 2, away: undefined } };
    expect(session(['clock', 'riding'])(board, 0)).toEqual([]);
    const next = session();
    expect(next(board, 0)).toEqual([{ type: 'score', side: 'home', value: 2 }]);
    expect(next(board, 1000)).toEqual([]);
    expect(next({ score: { home: 2, away: 3 } }, 2000)).toEqual([{ type: 'score', side: 'away', value: 3 }]);
  });
});

describe('riding time', () => {
  test('the first board writes who is on top, then the net, as one batch with top first', () => {
    expect(session()(advantage(5000, 'home', 'home'), 0)).toEqual([
      { type: 'top', side: 'home' },
      { type: 'riding', ms: { home: 5000, away: 0 } },
    ]);
  });

  test('a guest lead is written as guest milliseconds', () => {
    expect(session()(advantage(3000, 'away', null), 0)).toEqual([
      { type: 'top', side: null },
      { type: 'riding', ms: { home: 0, away: 3000 } },
    ]);
  });

  test('a running clock with someone on top is not rewritten while the console keeps pace', () => {
    const next = session();
    next({ ...clock(180_000, true), ...advantage(0, null, null) }, 0);
    next({ ...clock(179_000, true), ...advantage(1000, 'home', 'home') }, 1000);
    expect(next({ ...clock(178_000, true), ...advantage(2000, 'home', 'home') }, 2000)).toEqual([]);
    expect(next({ ...clock(177_000, true), ...advantage(3000, 'home', 'home') }, 3000)).toEqual([]);
  });

  test('a stopped clock is corrected on any difference', () => {
    const next = session();
    next({ ...clock(180_000, false), ...advantage(5000, 'home', null) }, 0);
    expect(next({ ...clock(180_000, false), ...advantage(5000, 'home', null) }, 1000)).toEqual([]);
    expect(next({ ...clock(180_000, false), ...advantage(4000, 'home', null) }, 2000)).toEqual([{ type: 'riding', ms: { home: 4000, away: 0 } }]);
  });

  test('a running clock is corrected when the server has drifted past what the display can show', () => {
    const next = session();
    next({ ...clock(180_000, true), ...advantage(0, null, null) }, 0);
    next({ ...clock(175_000, true), ...advantage(0, null, 'home') }, 5000);
    // Three seconds on, the console still reads zero: the operator cleared it.
    expect(next({ ...clock(172_000, true), ...advantage(0, null, null) }, 8000)).toEqual([
      { type: 'top', side: null },
      { type: 'riding', ms: { home: 0, away: 0 } },
    ]);
  });

  test('without the riding group nothing about riding is written', () => {
    expect(session(['clock'])(advantage(5000, 'home', 'home'), 0)).toEqual([]);
  });
});

/** A console playing a bout, a frame every half second as ours does, and the server's own arithmetic fed what the feed writes. */
describe('against a console that plays a bout', () => {
  const GAME = GameId.parse('2026-27/2026-12-04/lehigh-wr.at.drexel-wr');
  const FEED = SourceId.parse('allsport');
  const FRAME_MS = 500;

  /** Who is on top by second, and whether the clock runs: home 5 to 35, nobody 35 to 45, guest 45 to 60, then the clock stops. */
  const topAt = (s: number) => (s >= 5 && s < 35 ? 'home' : s >= 45 && s < 60 ? 'away' : null);
  const runningAt = (s: number) => s < 60;
  const fmt = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

  test('the server tracks the console within 1.5 s, and a correction is rare', () => {
    let live: wrestling.WrestlingLive = wrestling.initialWrestling(GAME, 'wr');
    const apply = (command: wrestling.WrestlingCommand, source: SourceId, now: number) => {
      const result = wrestling.applyWrestling(live, command, { source, now });
      if (!result.ok) throw new Error(`${command.type} refused: ${result.reason}`);
      live = result.live;
    };
    for (const group of ['clock', 'score', 'riding'] as const) apply({ type: 'authority', group, source: FEED, from: undefined }, wrestling.OPERATOR, 0);
    apply({ type: 'current', weight: '125' }, wrestling.OPERATOR, 0);

    const board = createWrestlingCgBoard();
    let sent = NOTHING_WRESTLING_SENT;
    let trueNet = 0;
    let remaining = 180_000;
    let clockText = fmt(remaining);
    let advantageText = '0:00';
    let mark = ' ';
    let corrections = 0;
    let worst = 0;

    for (let frame = 0; frame * FRAME_MS <= 70_000; frame++) {
      const now = frame * FRAME_MS;
      const s = now / 1000;
      if (frame > 0 && runningAt(s)) {
        remaining -= FRAME_MS;
        const top = topAt(s - 0.001);
        trueNet += top === 'home' ? FRAME_MS : top === 'away' ? -FRAME_MS : 0;
      }
      // Frames alternate: one carries the clock, the next the advantage time.
      if (frame % 2 === 0) clockText = fmt(remaining);
      else {
        advantageText = fmt(Math.abs(trueNet));
        mark = trueNet > 0 ? '<' : trueNet < 0 ? '>' : mark;
      }
      board.apply(wrestlingCgText({ clock: clockText, clockStopped: runningAt(s) ? ' ' : 's', period: '1', advantage: advantageText, advantageHome: mark === '<' ? '<' : ' ', advantageAway: mark === '>' ? '>' : ' ' }), now);

      const planned = wrestlingCommandsFor(board.read(now), sent, now, ALL);
      for (const command of planned.commands) {
        if (command.type === 'riding' && frame > 2) corrections++;
        apply(command, FEED, now);
      }
      sent = planned.sent;

      const { leader, ms } = wrestling.ridingAt(live, '125', now);
      const served = leader === 'home' ? ms : leader === 'away' ? -ms : 0;
      if (s >= 1) worst = Math.max(worst, Math.abs(served - trueNet));
    }

    expect(worst).toBeLessThanOrEqual(1500);
    expect(corrections).toBeLessThanOrEqual(3);
  });
});
