import { describe, expect, test } from 'bun:test';
import { fresh, FROZEN_MS, hasPicture, type Health, isLost, LOST_MS, sampled } from './health';
import { headed, MOVE_MS, placeAt, still, uncovered } from './place';
import { aim, CLOSED, openness, type WallClock, type WallTiming } from './opening';

describe('a stream’s picture', () => {
  /** Samples a stream twice a second from `from` to `to`, its clock moving unless `frozen`. */
  const watch = (health: Health, from: number, to: number, frozen = false) => {
    let next = health;
    for (let now = from; now <= to; now += 500) next = sampled(next, { now, time: frozen ? Math.max(next.time, 0) : now / 1000, hasFrame: true });
    return next;
  };

  test('shows once the stream has run for a second, and not for its first still frame', () => {
    const still = watch(fresh(0), 500, 3000, true);
    expect(hasPicture(still, 3000)).toBe(false);
    expect(hasPicture(watch(fresh(0), 500, 1000), 1000)).toBe(false);
    expect(hasPicture(watch(fresh(0), 500, 2500), 2500)).toBe(true);
  });

  test('goes when the stream freezes, and the stream is lost if it stays frozen', () => {
    const running = watch(fresh(0), 500, 5000);
    expect(hasPicture(watch(running, 5500, 5000 + FROZEN_MS - 500, true), 5000 + FROZEN_MS - 500)).toBe(true);
    const frozen = watch(running, 5500, 5000 + FROZEN_MS, true);
    expect(hasPicture(frozen, 5000 + FROZEN_MS)).toBe(false);
    expect(isLost(frozen, 5000 + LOST_MS - 1)).toBe(false);
    expect(isLost(frozen, 5000 + LOST_MS)).toBe(true);
  });
});

describe('a box of the wall', () => {
  const timing: WallTiming = { intro: [60, 84], stagger: 6, outro: [0, 12] };
  const at = (frames: number) => (frames * 1000) / 60;
  const playing: WallClock = { playedAt: 0, stoppedAt: null };
  const box = { index: 0, open: true, now: 0, clock: playing, timing };

  test('opens at its turn in the intro, each later one after the last', () => {
    const first = aim(CLOSED, box);
    expect([openness(first, at(60)), openness(first, at(84))]).toEqual([0, 1]);
    expect(openness(first, at(70))).toBeGreaterThan(0);
    const third = aim(CLOSED, { ...box, index: 2 });
    expect([openness(third, at(72)), openness(third, at(96))]).toEqual([0, 1]);
  });

  test('stays closed until the graphic plays, and opens at once when its stream comes late', () => {
    expect(aim(CLOSED, { ...box, clock: { playedAt: null, stoppedAt: null } })).toBe(CLOSED);
    const late = aim(CLOSED, { ...box, now: at(300) });
    expect([openness(late, at(300)), openness(late, at(324))]).toEqual([0, 1]);
  });

  test('closes from where it is when hidden mid-move, and with the outro when cleared', () => {
    const opening = aim(CLOSED, box);
    const halfway = openness(opening, at(66));
    const hidden = aim(opening, { ...box, open: false, now: at(66) });
    expect(openness(hidden, at(66))).toBe(halfway);
    expect(openness(hidden, at(90))).toBe(0);
    const cleared = aim(opening, { ...box, now: at(200), clock: { playedAt: 0, stoppedAt: at(200) } });
    expect([openness(cleared, at(200)), openness(cleared, at(212))]).toEqual([1, 0]);
  });

  test('a box already on its way keeps its move', () => {
    const opening = aim(CLOSED, box);
    expect(aim(opening, { ...box, now: at(70) })).toBe(opening);
  });
});

describe('a box that moves', () => {
  const [a, b, c] = [{ x: 0, y: 0, scale: 1 }, { x: 800, y: 400, scale: 0.5 }, { x: 0, y: 400, scale: 0.5 }];

  test('leaves from where it is, lands on its place, and keeps a move it is already making', () => {
    const move = headed(still(a), b, 1000);
    expect(placeAt(move, 1000)).toEqual(a);
    const halfway = placeAt(move, 1000 + MOVE_MS / 2);
    expect([halfway.x, halfway.y, halfway.scale].map((value) => Math.round(value * 100) / 100)).toEqual([400, 200, 0.75]);
    expect(placeAt(move, 1000 + MOVE_MS)).toEqual(b);
    expect(headed(move, { ...b }, 1200)).toBe(move);
    const turned = headed(move, c, 1000 + MOVE_MS / 2);
    expect(placeAt(turned, 1000 + MOVE_MS / 2)).toEqual(halfway);
  });

  test('shows only the video the boxes in front leave', () => {
    const area = { left: 0, top: 0, right: 100, bottom: 100 };
    const size = (left: readonly { left: number; top: number; right: number; bottom: number }[] | null) => left?.reduce((sum, each) => sum + (each.right - each.left) * (each.bottom - each.top), 0);
    expect(uncovered(area, [{ left: 100, top: 0, right: 200, bottom: 100 }])).toBeNull();
    expect(size(uncovered(area, [{ left: 50, top: 50, right: 200, bottom: 200 }]))).toBe(7500);
    // Two that overlap each other are not taken away twice.
    expect(size(uncovered(area, [{ left: 50, top: 50, right: 200, bottom: 200 }, { left: 60, top: 40, right: 80, bottom: 200 }]))).toBe(7300);
    expect(uncovered(area, [{ left: -10, top: -10, right: 110, bottom: 110 }])).toEqual([]);
  });
});
