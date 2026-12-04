import { describe, expect, test } from 'bun:test';
import { GameId, type Player, SourceId, wrestling } from '@dtv/domain';
import { CALL_KEYS, releaseFor } from './keys';
import { nextBoutCommands, offMatCommands, onMatCommands, parseBoutClock, parseRank, pickerOrder, scoreCommand } from './rules';

const GAME = GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr');
const ALLSPORT = SourceId.parse('allsport');
const BASE: wrestling.WrestlingLive = { ...wrestling.initialWrestling(GAME, 'wr'), startWeight: '133' };

describe('putting a bout on the mat', () => {
  test('the first bout takes the dual live and gives a fresh clock while the operator holds it', () => {
    expect(onMatCommands(BASE, '157')).toEqual([
      { type: 'current', weight: '157' },
      { type: 'phase', phase: 'live' },
      { type: 'period', period: 1 },
      { type: 'clockSet', remainingMs: 180_000, running: false },
    ]);
  });

  test('a feed holding the clock keeps it', () => {
    const live = { ...BASE, phase: 'live' as const, authority: { ...BASE.authority, clock: ALLSPORT } };
    expect(onMatCommands(live, '157')).toEqual([{ type: 'current', weight: '157' }]);
  });

  test('taking a bout off the mat stops a running clock the operator holds first, and leaves a feed’s clock alone', () => {
    const live = { ...BASE, phase: 'live' as const, current: '157' as const };
    expect(offMatCommands(live)).toEqual([{ type: 'current', weight: null }]);
    const running = { ...live, clock: { running: true as const, remainingMs: 120_000, since: 0 } };
    expect(offMatCommands(running)).toEqual([{ type: 'clock', action: 'stop' }, { type: 'current', weight: null }]);
    expect(offMatCommands({ ...running, authority: { ...BASE.authority, clock: ALLSPORT } })).toEqual([{ type: 'current', weight: null }]);
    expect(offMatCommands(BASE)).toEqual([]);
  });

  test('next bout follows the bout order and stops after the last', () => {
    const live = { ...BASE, phase: 'live' as const, authority: { ...BASE.authority, clock: ALLSPORT } };
    expect(nextBoutCommands({ ...live, current: '285' })).toEqual([{ type: 'current', weight: '125' }]);
    expect(nextBoutCommands({ ...live, current: '125' })).toEqual([]);
  });
});

describe('scoring by hand', () => {
  const onMat = { ...BASE, current: '157' as const, bouts: { ...BASE.bouts, '157': { ...BASE.bouts['157'], score: { away: 4, home: 1 } } } };

  test('sends the scoreboard score moved by the change, never below zero', () => {
    expect(scoreCommand(onMat, 'away', 3)).toEqual({ type: 'score', side: 'away', value: 7 });
    expect(scoreCommand(onMat, 'home', -1)).toEqual({ type: 'score', side: 'home', value: 0 });
    expect(scoreCommand({ ...onMat, bouts: { ...onMat.bouts, '157': { ...onMat.bouts['157'], score: { away: 4, home: 0 } } } }, 'home', -1)).toBeNull();
  });

  test('sends nothing with no bout on the mat or a result confirmed', () => {
    expect(scoreCommand(BASE, 'away', 1)).toBeNull();
    const decided = { ...onMat, bouts: { ...onMat.bouts, '157': { ...onMat.bouts['157'], result: { type: 'forfeit' as const, winner: 'away' as const } } } };
    expect(scoreCommand(decided, 'away', 1)).toBeNull();
  });
});

test('the picker lists the weight first, then the rest in weight order', () => {
  const player = (lastName: string, weightClass: wrestling.Weight | null) => ({ firstName: '', lastName, weightClass }) as Player;
  const order = pickerOrder([player('Heavy', '285'), player('Light', '125'), player('Zed', '157'), player('Able', '157'), player('Unset', null)], '157');
  expect(order.map((each) => each.lastName)).toEqual(['Able', 'Zed', 'Light', 'Heavy', 'Unset']);
});

test('typed times and ranks', () => {
  expect(parseBoutClock('3:36')).toBe(216_000);
  expect(parseBoutClock(' 0:07 ')).toBe(7_000);
  expect(parseBoutClock('3:60')).toBeNull();
  expect(parseBoutClock('fall')).toBeNull();
  expect(parseRank('')).toBeNull();
  expect(parseRank('4')).toBe(4);
  expect(parseRank('0')).toBeUndefined();
  expect(parseRank('100')).toBeUndefined();
});

describe('call keys', () => {
  const held = (points: number): wrestling.Held => ({ side: 'home', points, at: 1000 });

  test('a key names the move for the oldest held change', () => {
    expect(releaseFor('KeyT', held(3))).toEqual({ type: 'release', side: 'home', at: 1000, call: 'takedown' });
    expect(releaseFor('KeyN', held(4))).toEqual({ type: 'release', side: 'home', at: 1000, call: 'nearFall' });
    expect(releaseFor('Space', held(2))).toEqual({ type: 'release', side: 'home', at: 1000, call: null });
  });

  test('a move that does not score the held points, or nothing held, does nothing', () => {
    expect(releaseFor('KeyT', held(2))).toBeNull();
    expect(releaseFor('KeyE', held(3))).toBeNull();
    expect(releaseFor('KeyT', undefined)).toBeNull();
    expect(releaseFor('KeyQ', held(3))).toBeNull();
  });

  test('every call has a key', () => {
    expect(CALL_KEYS.map((key) => key.call).filter(Boolean).sort()).toEqual(Object.keys(wrestling.CALLS).sort() as wrestling.Call[]);
  });
});
