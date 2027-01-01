import { expect, test } from 'bun:test';
import { easternDay, parseScoreboard, scoreboardPath } from './out-of-town';

const competitor = (homeAway: 'home' | 'away', id: string, score: string) => ({
  homeAway,
  score,
  records: [{ type: 'total', summary: '9-4' }, { type: 'home', summary: '5-1' }],
  team: { id, location: `School ${id}`, shortDisplayName: `School ${id}`, abbreviation: `S${id}`, color: 'CC0001', logo: `https://a.espncdn.com/${id}.png` },
});
/** An event as ESPN sends one, with only the fields we read. */
const event = (id: string, date: string, status: { name: string; state: string; completed?: boolean; description?: string }, period = 0, displayClock = '0:00') => ({
  id,
  date,
  competitions: [{ timeValid: true, competitors: [competitor('home', '111', '57'), competitor('away', '2275', '52')], status: { period, displayClock, type: status } }],
});
const LIVE = { name: 'STATUS_IN_PROGRESS', state: 'in' };
const FINAL = { name: 'STATUS_FINAL', state: 'post', completed: true };
const clockOf = (program: 'mbb' | 'wbb', ...args: Parameters<typeof event>) => {
  const [game] = parseScoreboard({ events: [event(...args)] }, program).games;
  return [game!.phase, game!.period, game!.clock, game!.score];
};
const AT = '2027-01-01T18:00Z';
const score = { away: 52, home: 57 };

test('the clock reads as the graphics print it, in quarters for the women and halves for the men', () => {
  expect(clockOf('wbb', '1', AT, LIVE, 3, '4:12')).toEqual(['live', '3rd', '4:12', score]);
  expect(clockOf('mbb', '1', AT, LIVE, 3, '4:12')).toEqual(['live', 'OT', '4:12', score]);
  expect(clockOf('wbb', '1', AT, LIVE, 6, '0:09.5')).toEqual(['live', '2OT', '0:09.5', score]);
  expect(clockOf('mbb', '1', AT, { name: 'STATUS_HALFTIME', state: 'in' }, 1)).toEqual(['live', '', 'Half', score]);
  expect(clockOf('wbb', '1', AT, { name: 'STATUS_END_PERIOD', state: 'in' }, 1)).toEqual(['live', 'End', '1st', score]);
  expect(clockOf('mbb', '1', AT, FINAL, 2)).toEqual(['final', '', 'Final', score]);
  expect(clockOf('mbb', '1', AT, FINAL, 4)).toEqual(['final', '', 'Final/2OT', score]);
});

test('a game not being played has no score', () => {
  expect(clockOf('wbb', '1', AT, { name: 'STATUS_SCHEDULED', state: 'pre' })).toEqual(['before', '', '1:00 PM', null]);
  expect(clockOf('wbb', '1', AT, { name: 'STATUS_POSTPONED', state: 'post', description: 'Postponed' })).toEqual(['off', '', 'Postponed', null]);
});

test('games come in the order they start, and one that cannot be read is named and left out', () => {
  const { games, skipped } = parseScoreboard({ events: [event('3', '2027-01-01T23:00Z', FINAL), event('2', AT, FINAL), { id: '9', date: AT }, event('1', AT, FINAL)] }, 'wbb');
  expect(games.map((game) => game.id as string)).toEqual(['1', '2', '3']);
  expect(skipped).toEqual(['9']);
  expect(games[0]!.teams.away).toEqual({ espnId: '2275', name: 'School 2275', abbreviation: 'S2275', logo: 'https://a.espncdn.com/2275.png' as never, color: '#cc0001' as never, record: '9-4' });
  expect(() => parseScoreboard({ error: 'down' }, 'wbb')).toThrow();
});

test('a day is New York’s, and wrestling has no scoreboard', () => {
  expect(easternDay('2027-01-03T00:00Z')).toBe('2027-01-02');
  expect(scoreboardPath('wbb', '10', '2027-01-02')).toBe('/apis/site/v2/sports/basketball/womens-college-basketball/scoreboard?groups=10&dates=20270102&limit=100');
  expect(scoreboardPath('wr', '10', '2027-01-02')).toBeNull();
});
