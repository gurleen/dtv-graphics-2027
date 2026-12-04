import { expect, test } from 'bun:test';
import { createCgFramer } from './cg';
import { createWrestlingCgBoard } from './wrestling-cg';

/** Frames captured from our console on 2026-12-04, each with the checksum it sent. */
const CAPTURE = {
  resting: ['30:00  s 0 0 0 01    0:00   5:00 5:00 1:30 1:30', '65'],
  /** Bout 2-3, teams 1-1, period 1, clock running, home on top with 0:05 of net advantage. */
  homeRiding: ['29:42    1 1 2 31    0:05<  5:00 5:00 1:30 1:30', '48'],
  /** Then guest on top, wearing home's advantage down. */
  guestRiding: ['29:40    1 1 2 31    0:05<  5:00 5:00 1:30 1:30', '46'],
  /** Period 2, clock stopped, guest ahead 0:03 on net advantage. */
  stopped: ['28:44  s 1 1 2 32    0:03 > 5:00 5:00 1:30 1:30', '9D'],
} as const;

const frame = ([text, checksum]: readonly [string, string]) => Uint8Array.from(`\u0001${text}${checksum}\u0004`, (character) => character.charCodeAt(0));

test('captured wrestling frames pass the CG framer and checksum', () => {
  const framed = createCgFramer().push(Uint8Array.from(Object.values(CAPTURE).flatMap((message) => [...frame(message)])));
  expect(framed).toEqual(Object.values(CAPTURE).map(([text]) => ({ kind: 'message', text })));
});

test('the resting frame reads as a stopped clock, nil scores, no advantage and full blood and injury time', () => {
  const board = createWrestlingCgBoard();
  board.apply(CAPTURE.resting[0], 0);
  expect(board.read(0)).toEqual({
    clock: { remainingMs: 1_800_000, running: false, precisionMs: 1000 },
    period: 1,
    score: { home: 0, away: 0 },
    teamScore: { home: 0, away: 0 },
    advantage: { ms: 0, side: null, top: null },
    blood: { home: { remainingMs: 300_000, precisionMs: 1000 }, away: { remainingMs: 300_000, precisionMs: 1000 } },
    injury: { home: { remainingMs: 90_000, precisionMs: 1000 }, away: { remainingMs: 90_000, precisionMs: 1000 } },
  });
});

test('the board reads the bout and team scores, the period and a stopped clock', () => {
  const board = createWrestlingCgBoard();
  board.apply(CAPTURE.stopped[0], 0);
  expect(board.read(0)).toMatchObject({
    clock: { remainingMs: 1_724_000, running: false },
    period: 2,
    score: { home: 2, away: 3 },
    teamScore: { home: 1, away: 1 },
    advantage: { ms: 3_000, side: 'away', top: null },
  });
});

test('the advantage clock names who is on top from its direction, and neither once it holds still', () => {
  const board = createWrestlingCgBoard();
  board.apply(CAPTURE.homeRiding[0].replace('0:05<', '0:04<'), 0);
  board.apply(CAPTURE.homeRiding[0], 500);
  expect(board.read(500)).toMatchObject({ clock: { running: true }, advantage: { ms: 5_000, side: 'home', top: 'home' } });
  board.apply(CAPTURE.guestRiding[0].replace('0:05<', '0:04<'), 1_000);
  expect(board.read(1_000).advantage).toEqual({ ms: 4_000, side: 'home', top: 'away' });
  expect(board.read(3_000).advantage).toEqual({ ms: 4_000, side: 'home', top: null });
});

test('at 0:00 the old leader’s mark stays on, and the side wearing it down is still on top', () => {
  const board = createWrestlingCgBoard();
  board.apply('29:35    1 1 2 31    0:01<  5:00 5:00 1:30 1:30', 0);
  board.apply('29:35    1 1 2 31    0:00<  5:00 5:00 1:30 1:30', 500);
  expect(board.read(500).advantage).toEqual({ ms: 0, side: null, top: 'away' });
});

test('the lead changing hands through 0:00 keeps the new leader on top as the mark flips', () => {
  const board = createWrestlingCgBoard();
  const tops = ['0:01<  ', '0:00<  ', '0:01 > ', '0:02 > '].map((advantage, index) => {
    board.apply(`29:35    1 1 2 31    ${advantage}5:00 5:00 1:30 1:30`, index * 1000);
    return board.read(index * 1000).advantage?.top;
  });
  expect(tops).toEqual([null, 'away', 'away', 'away']);
});
