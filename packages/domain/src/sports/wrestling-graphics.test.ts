import { expect, test } from 'bun:test';
import { GameId } from '../ids';
import { wrestling } from './index';

const { bugWeight, dualScoreAround, initialWrestling, resultCode, resultParts, seasonLine, WrestlingPlayerSeasonStats } = wrestling;

const GAME = GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr');

test('the bug shows the bout on the mat, or the start weight before the first', () => {
  expect(bugWeight({ startWeight: '133', current: null })).toBe('133');
  expect(bugWeight({ startWeight: '133', current: '157' })).toBe('157');
});

test('a result splits into its code and detail, which join back into the result code', () => {
  const results: wrestling.Result[] = [
    { type: 'decision', winner: 'home', score: { away: 5, home: 8 } },
    { type: 'fall', winner: 'away', atMs: 252_000 },
    { type: 'forfeit', winner: 'home' },
  ];
  expect(results.map(resultParts)).toEqual([
    { code: 'DEC', detail: '8-5' },
    { code: 'FALL', detail: '4:12' },
    { code: 'FOR', detail: '' },
  ]);
  expect(results.map(resultCode)).toEqual(['DEC 8-5', 'FALL 4:12', 'FOR']);
});

test('the dual score around a bout counts the bouts before it, or through it, in bout order', () => {
  const live = initialWrestling(GAME, 'wr');
  const decided = (weight: wrestling.Weight, result: wrestling.Result) => ({ ...live.bouts[weight], result });
  const dual: wrestling.WrestlingLive = {
    ...live,
    startWeight: '133',
    deductions: { away: 1, home: 0 },
    bouts: {
      ...live.bouts,
      '133': decided('133', { type: 'decision', winner: 'away', score: { away: 12, home: 3 } }),
      '157': decided('157', { type: 'decision', winner: 'home', score: { away: 5, home: 8 } }),
      // 125 is wrestled last from a 133 start, so it counts for no earlier bout.
      '125': decided('125', { type: 'fall', winner: 'home', atMs: 60_000 }),
    },
  };
  expect(dualScoreAround(dual, '157', 'before')).toEqual({ away: 3, home: 0 });
  expect(dualScoreAround(dual, '157', 'after')).toEqual({ away: 3, home: 3 });
  expect(dualScoreAround(dual, '133', 'before')).toEqual({ away: -1, home: 0 });
  expect(dualScoreAround(dual, '125', 'after')).toEqual(wrestling.dualScore(dual));
});

test('a season line leads with the record and names only the stats that hold', () => {
  const stats = WrestlingPlayerSeasonStats.parse({ sport: 'wrestling', wins: 13, losses: 2, falls: 4, techFalls: 0, majors: 3 });
  expect(seasonLine(stats)).toEqual(['13-2', '4 Falls', '3 Majors']);
  expect(seasonLine(WrestlingPlayerSeasonStats.parse({ sport: 'wrestling' }))).toEqual([]);
  expect(seasonLine(WrestlingPlayerSeasonStats.parse({ sport: 'wrestling', wins: 7, falls: 1, techFalls: 1, majors: 1 }))).toEqual(['7-0', '1 Fall', '1 Tech Fall', '1 Major']);
});
