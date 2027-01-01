#!/usr/bin/env bun
/**
 * The Out of Town page and its two graphics, with OBS's page watching: alex pastes stream links, hides,
 * shows and features games, and a stream dies and comes back. Then the full screen and the card air on program. A stand-in answers for ESPN and the stream hosts.
 *
 *   .claude/skills/verify/scripts/out-of-town-host.ts --port=8999 &
 *   DTV_ESPN_ORIGIN=http://localhost:8999 .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/out-of-town.ts --port=8998 [--links-only]
 *
 * `--links-only` stops before the graphics, which need their signed scenes in build/riv.
 */

import { first, session } from '../scripts/lib';

const HOST = 'http://localhost:8999';
/** Runs out eight seconds after its first use. Every check of game two after that is of a stream whose link is dead. */
const BRIEF = `${HOST}/brief/${Date.now()}/master.m3u8`;
const BOARD = 'basketball-v2/out-of-town-board';
const CARD = 'basketball-v2/out-of-town-card';
const s = await session('out-of-town');
type Page = Awaited<ReturnType<typeof s.operator>>;

interface Video {
  readonly time: number;
  readonly silent: boolean;
  readonly paused: boolean;
  readonly opacity: number;
  readonly box: readonly number[];
}
const videos = (page: Page, within: string): Promise<Video[]> =>
  page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${within} video`)})].map((v) => {
    const r = v.getBoundingClientRect();
    return { time: v.currentTime, silent: v.muted && v.volume === 0, paused: v.paused, opacity: Number(getComputedStyle(v).opacity), box: [r.x, r.y, r.width, r.height].map(Math.round) };
  })`);
/** Whether each video's clock moves over a second and a half. */
const moving = async (page: Page, within: string) => {
  const before = await videos(page, within);
  await Bun.sleep(1500);
  return (await videos(page, within)).map((video, index) => video.time > (before[index]?.time ?? Infinity));
};

await s.run(async () => {
  const alex = await s.operator('alex');
  await alex.locator('.show-list li', { hasText: 'Saint Joseph' }).getByRole('button', { name: 'Activate' }).click();
  await alex.getByRole('link', { name: 'Out of Town' }).click();
  const row = (name: string) => alex.getByRole('listitem', { name });
  const one = row('Campbell at William & Mary');
  const two = row('Hofstra at Northeastern');
  await one.waitFor();
  s.check((await alex.locator('.out-of-town-game').count()) === 5, 'the page lists the five other games');
  s.check((await one.getByRole('button', { name: /video/ }).isDisabled()), 'a game with no link has no video to show');
  await s.shoot(alex, 'no-links');

  const program = await s.renderer('/renderer');

  const paste = async (game: typeof one, link: string) => {
    await game.getByRole('textbox').focus();
    await alex.evaluate(`navigator.clipboard.writeText(${JSON.stringify(link)})`);
    await alex.keyboard.press('ControlOrMeta+V');
  };
  await alex.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await paste(one, `${HOST}/one/master.m3u8`);
  await s.until('pasting a link sets it, and the row says it plays', () => one.locator('.game-state').innerText(), (text) => text === 'Playing, on the full screen');
  await two.getByRole('textbox').fill(BRIEF);
  await two.getByRole('button', { name: 'Set', exact: true }).click();
  await s.until('a typed link sets with the button', () => two.locator('.game-state').innerText(), (text) => text === 'Playing, on the full screen');
  await row('Hampton at N.C. A&T').getByRole('textbox').fill(`${HOST}/page`);
  await alex.keyboard.press('Enter');
  await s.until('a web page’s link is called what it is', () => row('Hampton at N.C. A&T').locator('.game-state').innerText(), (text) => text.startsWith('That link is not an HLS stream'));
  await row('Towson at Stony Brook').getByRole('textbox').fill(`${HOST}/locked.m3u8`);
  await alex.keyboard.press('Enter');
  await s.until('a refused link says so', () => row('Towson at Stony Brook').locator('.game-state').innerText(), (text) => text.includes('refused the link (403)'));
  await row('Monmouth at UNC Wilmington').getByRole('textbox').fill('not a link');
  await alex.keyboard.press('Enter');
  await s.until('text that is no link is refused', () => row('Monmouth at UNC Wilmington').locator('.game-state').innerText(), (text) => text.startsWith('The link must start with'));
  s.check((await videos(alex, '.thumbnail')).every((video) => video.silent), 'every thumbnail is muted at no volume');
  await s.shoot(alex, 'links');

  // Nobody watches meanwhile: the program page loads no stream, and the page that does is not open yet.
  await alex.getByRole('link', { name: 'Show', exact: true }).click();
  await Bun.sleep(16_000);
  s.check((await fetch(BRIEF)).status === 403, 'the second link has run out');
  await alex.getByRole('link', { name: 'Out of Town' }).click();
  await s.until('back on the page, its stream starts again all the same', () => two.locator('.game-state').innerText(), (text) => text === 'Playing, on the full screen');

  const always = await s.renderer('/renderer/out-of-town');
  await s.until('the page of its own plays both streams with nothing on program', () => videos(always, '[data-streams]'), (all) => all.filter((video) => video.time > 0 && video.silent).length === 2);
  s.check((await videos(program, '[data-streams]')).length === 0, 'and the program page loads none of them');

  await two.getByRole('button', { name: /^Hide the video/ }).click();
  await s.until('hiding a game says so', () => two.locator('.game-state').innerText(), (text) => text === 'Playing, hidden');
  s.check((await moving(always, '[data-streams]')).filter(Boolean).length === 2, 'the hidden stream plays on in the page of its own');
  await alex.reload();
  await two.waitFor();
  s.check((await two.getByRole('textbox').inputValue()) === BRIEF, 'a reload keeps the links');
  s.check(await two.getByRole('button', { name: /^Show the video/ }).isVisible(), 'and what is hidden');

  const feature = (game: typeof one) => game.getByRole('button', { name: /^Feature / });
  const boxes = async () => {
    const board = await first((signal) => s.api.outOfTown.watch(undefined, { signal }));
    return [...board.games].sort((a, b) => a.box - b.box).map((game) => `${game.id}${game.featured ? '*' : ''}`).join(' ');
  };
  await feature(two).click();
  await s.until('featuring a game gives it the first box', boxes, (order) => order === '402* 401 403 404 405');
  await feature(one).click();
  await s.until('featuring another trades the two', boxes, (order) => order === '401* 402 403 404 405');
  await s.shoot(alex, 'featured');
  await feature(one).click();
  await s.until('pressing it again makes the boxes even', boxes, (order) => order === '401 402 403 404 405');
  if (process.argv.includes('--links-only')) return;

  await s.waitRendered(always, { card: BOARD }, 'the page of its own has the full screen up, with nothing on program');

  const cue = (name: string) => alex.locator('.quick-row', { hasText: name });
  const shown = async (page = always) => (await videos(page, '[data-streams]')).filter((video) => video.opacity === 1);
  await s.until('with one video, the shown game’s', shown, (all) => all.length === 1);
  // The boxes are still travelling from the press that made them even, and slow to a crawl at the end, so the wait is longer than a move.
  const firstBox = async () => JSON.stringify((await shown())[0]?.box);
  let before = await firstBox();
  await s.until('the boxes come to rest', async () => {
    const last = before;
    await Bun.sleep(900);
    return (before = await firstBox()) === last;
  }, Boolean);
  await s.shoot(always, 'board-one-video');
  await two.getByRole('button', { name: /^Show the video/ }).click();
  await s.until('showing the other game puts its video up', shown, (all) => all.length === 2);
  const after = await firstBox();
  s.check(after === before, `and moves no other box: ${before}, then ${after}`);
  await s.shoot(always, 'board-two-videos');
  s.check((await shown()).every((video) => video.silent), 'both are silent');

  await fetch(`${HOST}/stall?on=1`);
  await s.until('a stream that dies gives its box back to the score', shown, (all) => all.length === 1, 45_000);
  await s.shoot(always, 'board-stream-died');
  await fetch(`${HOST}/stall?on=0`);
  await s.until('and comes back by itself', shown, (all) => all.length === 2, 45_000);

  // Recorded in the page, a sample every frame: a video that stopped, jumped or was replaced would show.
  const record = (page: Page) =>
    page.evaluate(`new Promise((done) => {
      const all = [...document.querySelectorAll('[data-streams] video')].filter((v) => v.style.opacity === '1');
      const samples = [];
      const until = performance.now() + 1600;
      const step = () => {
        samples.push(all.map((v) => { const r = v.getBoundingClientRect(); return [r.x, r.y, r.width, v.currentTime, v.isConnected && v.style.opacity === '1' && !v.paused ? 1 : 0]; }));
        performance.now() < until ? requestAnimationFrame(step) : done(samples);
      };
      step();
    })`) as Promise<number[][][]>;
  const switchTo = async (game: typeof one, what: string) => {
    const [samples] = await Promise.all([record(always), Bun.sleep(150).then(() => feature(game).click())]);
    await s.shoot(always, `featured-${what.replaceAll(' ', '-')}`);
    s.check(samples.every((videos) => videos.length === 2 && videos.every((video) => video[4] === 1)), `${what}: both videos stay up and playing throughout`);
    const steps = samples.slice(1).flatMap((videos, index) => videos.map((video, each) => Math.hypot(video[0]! - samples[index]![each]![0]!, video[1]! - samples[index]![each]![1]!)));
    s.check(Math.max(...steps) > 1 && Math.max(...steps) < 400, `${what}: they travel, no frame further than ${Math.round(Math.max(...steps))} pixels`);
    s.check(samples.at(-1)!.every((video, each) => video[3]! > samples[0]![each]![3]! + 1), `${what}: their clocks run on through it`);
  };
  await switchTo(one, 'from even to one');

  await cue('Full screen').getByRole('button', { name: 'Air' }).click();
  await s.waitRendered(program, { card: BOARD }, 'the full screen graphic airs on program');
  await s.until('its streams start with it', () => shown(program), (all) => all.length === 2 && all.every((video) => video.silent));
  await s.shoot(alex, 'board-on-air');
  await switchTo(two, 'from one to two');
  s.check(JSON.stringify((await shown(program)).map((video) => video.box)) === JSON.stringify((await shown()).map((video) => video.box)), 'program moved with the page of its own');
  await switchTo(two, 'back to even');

  await cue('Full screen').getByRole('button', { name: 'Off air' }).click();
  await s.waitRendered(program, { card: 'empty' }, 'the graphic leaves');
  await s.until('and its streams stop', () => videos(program, '[data-streams]'), (all) => all.length === 0);
  s.check((await s.rendered(always))?.card?.phase === 'on', 'the page of its own keeps the full screen up');
  s.check((await moving(always, '[data-streams]')).filter(Boolean).length === 2, 'and its streams play on');
  await cue('Card').getByRole('button', { name: 'Air' }).click();
  await s.waitRendered(program, { card: CARD }, 'the card airs');
  await s.shoot(program, 'card');
});
