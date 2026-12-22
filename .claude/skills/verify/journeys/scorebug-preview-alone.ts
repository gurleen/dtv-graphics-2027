#!/usr/bin/env bun
/**
 * Preview on the Scorebug page empties my preview first, in one step. For basketball and for the
 * wrestling dual, alex's preview holds a card and a lower third; a Preview press on the page leaves only
 * its own graphic, my preview is never seen empty on the way, and program and sam's preview do not move.
 * On the Show page, Enter still adds to what other layers hold. The card, sam's cue and program are set
 * over the API, because no one page stacks them. Read over the API, so this runs without signed scenes.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/scorebug-preview-alone.ts --port=8998
 */

import { session } from '../scripts/lib';

const BASKETBALL = '2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb';
const DUAL = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const s = await session('scorebug-preview-alone');

await s.run(async () => {
  const alex = await s.operator('alex', 'scorebug');
  const cue = (operator: string, ref: unknown) => s.command({ type: 'cue', operator, ref } as never);
  const direct = (graphic: string, params = {}) => ({ kind: 'direct', graphic, params });
  const free = (graphic: string) => ({ kind: 'free', graphic });
  /** `layer:graphic` of each slot of alex's preview. */
  const mine = async () => Object.entries((await s.view('alex')).preview).map(([layer, slot]) => `${layer}:${slot!.graphic}`).sort();
  const others = async () => JSON.stringify([(await s.view('alex')).program, (await s.view('sam')).preview]);

  /** Presses a row's Preview over a stacked preview and checks what it leaves, and every state on the way. */
  const press = async (what: string, row: ReturnType<typeof alex.locator>, want: string, stack: () => Promise<unknown>) => {
    await stack();
    const stacked = await mine();
    s.check(stacked.length > 1, `${what}: my preview starts with ${stacked.join(' + ')}`);
    const before = await others();
    const seen: number[] = [];
    const watching = new AbortController();
    const watch = (async () => {
      for await (const view of await s.api.show.watch({ operator: 'alex' as never }, { signal: watching.signal })) seen.push(Object.keys(view.preview).length);
    })().catch(() => {});
    await s.until(`${what}: the watch is open`, async () => seen.length, (count) => count > 0);
    await row.getByRole('button', { name: 'Preview' }).click();
    await s.until(`${what}: only ${want} is left`, async () => (await mine()).join(), (now) => now === want);
    await s.until(`${what}: the row is marked PVW`, async () => row.getAttribute('data-pvw'), (mark) => mark !== null);
    const slot = JSON.stringify((await s.view('alex')).preview);
    await row.getByRole('button', { name: 'Preview' }).click();
    await Bun.sleep(300);
    s.check(JSON.stringify((await s.view('alex')).preview) === slot, `${what}: Preview again changes nothing, slot included`);
    watching.abort();
    await watch;
    s.check(seen.join() === `${stacked.length},1`, `${what}: my preview went from ${stacked.length} graphics to 1 in one step (saw ${seen.join()})`);
    s.check((await others()) === before, `${what}: program and sam's preview are as they were`);
  };

  await s.command({ type: 'activate', game: BASKETBALL as never });
  await alex.getByRole('link', { name: 'Show', exact: true }).click();
  await s.command({ type: 'air', operator: 'sam' as never, ref: free('basketball-v2/scorebug') as never });
  const cards = (await s.view('sam')).rundown.filter((each) => each.layer === 'card' && !each.error);
  await cue('sam', cards[0]!.ref);
  await s.pick(alex.locator('.cue-row', { hasText: 'Zach Spiker' }).first());
  const staff = 'lower:basketball-v2/staff-lower-third';
  await s.until('Show page: my preview follows the selection', async () => (await mine()).join(), (now) => now === staff);
  await s.command({ type: 'uncue', operator: 'alex' as never, layer: 'lower' });
  await cue('alex', cards[1]!.ref);
  await alex.evaluate('document.activeElement && document.activeElement.blur()');
  await alex.keyboard.press('Enter');
  await s.until('Show page: Enter adds the lower third beside the card', mine, (now) => now.length === 2 && now.includes(staff));
  await s.shoot(alex, 'show-stacked');

  await alex.getByRole('link', { name: 'Scorebug', exact: true }).click();
  const sliders = alex.getByRole('region', { name: 'Scorebug sliders' });
  const venue = sliders.locator('.quick-row', { hasText: 'Venue' });
  await venue.waitFor();
  const stack = async () => {
    await cue('alex', cards[1]!.ref);
    await cue('alex', free('basketball-v2/scorebug'));
  };
  const slider = 'lower:basketball-v2/scorebug-slider';
  await press('slider over the Show page stack', venue, slider, async () => {});
  await s.shoot(alex, 'basketball-slider-alone');
  await press('slider already in preview, under a card and the scorebug', venue, slider, stack);
  await alex.locator('.roster-player').first().click();
  const player = alex.getByRole('region', { name: 'Players' }).locator('.quick-row', { hasText: 'Lower third' });
  await press('player lower third', player, 'lower:basketball-v2/player-lower-third', stack);

  await stack();
  const kept = (await mine()).join();
  const refused = await s.command({ type: 'cue', operator: 'alex', ref: direct('basketball-v2/nope'), alone: true } as never).then(() => false, () => true);
  s.check(refused && (await mine()).join() === kept, 'a refused cue leaves my preview as it was');

  await s.command({ type: 'activate', game: DUAL as never });
  const cues = alex.getByRole('region', { name: 'Wrestling graphics' });
  await cues.waitFor();
  await cue('sam', direct('wrestling-v2/probable-lineups'));
  const dualStack = async () => {
    await cue('alex', direct('wrestling-v2/dual-scorecard'));
    await cue('alex', direct('wrestling-v2/bout-pop', { kind: 'custom', title: 'Test' }));
  };
  await press('wrestling, Bout scorebug', cues.locator('.quick-row', { hasText: 'Bout scorebug' }), 'bug:wrestling-v2/bout-scorebug', dualStack);
  await press('wrestling, Probable lineups', cues.locator('.quick-row', { hasText: 'Probable lineups' }), 'card:wrestling-v2/probable-lineups', dualStack);
  const pops = alex.getByRole('region', { name: 'Bug pops' });
  await pops.getByRole('radio', { name: 'Custom' }).click();
  await pops.getByLabel('Title').fill('Senior night');
  await press('wrestling, Bug pop', pops.locator('.quick-row'), 'lower:wrestling-v2/bout-pop', dualStack);
  await s.shoot(alex, 'wrestling-pop-alone');
});
