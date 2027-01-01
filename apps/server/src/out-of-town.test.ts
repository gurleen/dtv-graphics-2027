import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSnapshot, migrate, openDb, seed } from '@dtv/db';
import { EspnGameId, GameId, indexWorld, type OutOfTownGame } from '@dtv/domain';
import { createOutOfTown, type OutOfTown } from './out-of-town';

const GAME = GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb');
const DUAL = GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr');
const LINK = 'https://cdn.example.com/a.m3u8';
const id = (text: string) => EspnGameId.parse(text);

const db = openDb(':memory:');
migrate(db, { backupDir: '/dev/null' });
await seed(db, { dir: join(import.meta.dir, '../../../data/seed') });
const world = indexWorld(loadSnapshot(db));
db.sqlite.close();

const side = (homeAway: string, team: string, score: string) => ({ homeAway, score, team: { id: team, shortDisplayName: `School ${team}`, abbreviation: `S${team}` } });
const event = (event: string, away: string, home: string, state: 'pre' | 'in' | 'post', score = '10') => ({
  id: event,
  date: '2026-11-08T23:00Z',
  competitions: [{ competitors: [side('away', away, score), side('home', home, '12')], status: { period: 1, displayClock: '4:12', type: { name: state === 'in' ? 'STATUS_IN_PROGRESS' : 'OTHER', state, completed: state === 'post' } } }],
});

let dir: string;
let now: number;
let timers: { at: number; fire: () => void }[];
let active: GameId | null;
let answer: () => Response;
let asked: string[];
let published: { game: GameId | null; games: readonly OutOfTownGame[] }[];
let open: OutOfTown[];

const start = () => {
  const service = createOutOfTown({
    file: join(dir, 'out-of-town.json'),
    world: () => world,
    activeGame: () => active,
    clock: {
      now: () => now,
      at: (at, fire) => {
        const timer = { at, fire };
        timers.push(timer);
        return () => void (timers = timers.filter((each) => each !== timer));
      },
    },
    publish: (game, games) => published.push({ game, games }),
    fetch: async (url, init) => {
      asked.push(url);
      // As ESPN does: with no name of our own, `fetch` sends Bun's.
      if (/^Bun\b/.test(new Headers(init.headers).get('user-agent') ?? 'Bun')) return new Response('Access Denied', { status: 403 });
      return answer();
    },
  });
  open.push(service);
  return service;
};
const settle = () => Bun.sleep(1);
const sends = (...events: unknown[]) => (answer = () => Response.json({ events }));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dtv-out-of-town-'));
  now = Date.parse('2026-11-08T20:00:00-05:00');
  [timers, active, asked, published, open] = [[], GAME, [], [], []];
  // Saint Joseph's at Drexel is the active game.
  sends(event('1', '2603', '2182', 'in'), event('2', '2097', '2729', 'in'), event('3', '2275', '111', 'pre'));
});
afterEach(() => {
  for (const service of open) service.close();
  rmSync(dir, { recursive: true, force: true });
});

test('it asks for our conference’s games on the active game’s day, without the active game, and again every ten seconds', async () => {
  const service = start();
  await settle();
  expect(asked).toEqual(['https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=10&dates=20261108&limit=100']);
  expect(service.board()).toMatchObject({ game: GAME, day: '2026-11-08', checkedAt: now, problem: null });
  expect(published.at(-1)!.games.map((game) => game.id as string)).toEqual(['2', '3']);
  expect(timers.map((timer) => timer.at - now)).toEqual([10_000]);
  sends(event('2', '2097', '2729', 'post', '77'));
  timers[0]!.fire();
  await settle();
  expect(published.at(-1)!.games.map((game) => game.score)).toEqual([{ away: 77, home: 12 }]);
  // Nothing left to play: once a minute.
  expect(timers.at(-1)!.at - now).toBe(60_000);
});

test('an outage keeps the last scores and says so, and ESPN is asked again soon', async () => {
  const service = start();
  await settle();
  answer = () => new Response('', { status: 503 });
  timers[0]!.fire();
  await settle();
  expect(service.board().games).toHaveLength(2);
  expect(service.board().problem).toBe('ESPN answered 503');
  expect(timers.at(-1)!.at - now).toBe(10_000);
});

test('a link plays through the relay, is shown until it is hidden, and a new link keeps that', async () => {
  const service = start();
  await settle();
  expect(service.setLink(id('2'), LINK)).toEqual({ ok: true });
  const first = published.at(-1)!.games[0]!.video!;
  expect(first).toMatchObject({ url: expect.stringMatching(/^\/streams\/2\/[0-9a-f]{10}\/index\.m3u8$/), shown: true });
  service.setShown(id('2'), false);
  expect(published.at(-1)!.games[0]!.video).toEqual({ url: first.url, shown: false });
  service.setLink(id('2'), 'https://cdn.example.com/b.m3u8');
  expect(published.at(-1)!.games[0]!.video!.shown).toBe(false);
  expect(published.at(-1)!.games[0]!.video!.url).not.toBe(first.url);
  service.setLink(id('2'), null);
  expect(published.at(-1)!.games[0]!.video).toBeNull();
});

test('a featured game takes the first box, two featured in turn trade boxes, and none puts them back', async () => {
  const day = [event('2', '2097', '2729', 'in'), event('3', '2275', '111', 'pre'), event('4', '2261', '2448', 'pre'), event('5', '119', '2619', 'pre')];
  sends(...day);
  const service = start();
  await settle();
  const boxes = () => [...published.at(-1)!.games].sort((a, b) => a.box - b.box).map((game) => `${game.id}${game.featured ? '*' : ''}`).join(' ');
  expect(boxes()).toBe('2 3 4 5');
  service.setFeatured(id('4'));
  expect(boxes()).toBe('4* 2 3 5');
  service.setFeatured(id('5'));
  expect(boxes()).toBe('5* 2 3 4');
  expect(published.at(-1)!.games.map((game) => game.id as string)).toEqual(['2', '3', '4', '5']);
  // A game ESPN adds takes the last box, and a restart keeps them all.
  sends(...day, event('6', '2405', '350', 'pre'));
  timers.at(-1)!.fire();
  await settle();
  expect(boxes()).toBe('5* 2 3 4 6');
  service.close();
  const after = start();
  expect(boxes()).toBe('5* 2 3 4 6');
  after.setFeatured(null);
  expect(boxes()).toBe('2 3 4 5 6');
  expect(after.setFeatured(id('99')).ok).toBe(false);
});

test('it refuses a link that is not one, an unknown game, and showing a game without a stream', async () => {
  const service = start();
  await settle();
  expect(service.setLink(id('2'), 'rtmp://cdn.example.com/a')).toEqual({ ok: false, detail: 'The link must start with https:// or http://' });
  expect(service.setLink(id('99'), LINK).ok).toBe(false);
  expect(service.setShown(id('2'), true)).toEqual({ ok: false, detail: 'That game has no stream link' });
});

test('a restart has the links, the scores and the relay’s key at once, in a file only its owner can read', async () => {
  const before = start();
  await settle();
  before.setLink(id('2'), LINK);
  before.close();
  answer = () => new Response('', { status: 503 });
  published = [];
  const after = start();
  expect(published[0]!.games.map((game) => [game.id as string, game.video?.shown])).toEqual([['2', true], ['3', undefined]]);
  expect(after.relayKey).toBe(before.relayKey);
  expect(after.linkOf('2')).toBe(LINK);
  expect(after.linkOf('constructor')).toBeNull();
  const file = join(dir, 'out-of-town.json');
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
  expect(readFileSync(file, 'utf8')).toContain(LINK);
});

test('it follows the active game: another sport has no games and asks nothing', async () => {
  const service = start();
  await settle();
  active = DUAL;
  service.follow();
  await settle();
  expect(service.board()).toMatchObject({ game: DUAL, games: [], problem: expect.stringMatching(/scoreboard|ESPN id/) });
  expect(asked).toHaveLength(1);
  active = null;
  service.follow();
  expect(service.board()).toMatchObject({ game: null, day: null, problem: null });
});

test('what a link opened is kept with it through a restart and a repeated paste, and goes with it', async () => {
  const service = start();
  await settle();
  const opened = { url: LINK, text: '#EXTM3U' };
  service.setLink(id('2'), LINK);
  service.keepOpened('2', LINK, opened);
  service.setLink(id('2'), LINK);
  service.close();
  const after = start();
  expect(after.openedOf('2')).toEqual(opened);
  expect([...after.links()]).toEqual([['2', LINK]]);
  const next = 'https://cdn.example.com/b.m3u8';
  after.setLink(id('2'), next);
  // One that was still being opened when the link was replaced.
  after.keepOpened('2', LINK, opened);
  expect(after.openedOf('2')).toBeNull();
});
