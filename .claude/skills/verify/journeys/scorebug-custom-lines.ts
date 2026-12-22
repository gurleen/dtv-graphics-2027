#!/usr/bin/env bun
/**
 * The Scorebug page's Reporting and Officials rows and custom lines. Alex airs the sideline reporter, airs
 * the officials a feed names, corrects one on air and hands the names back, adds a custom
 * line and airs it, and reloads: the line is still there, still marked on air. Sam, in a browser of
 * their own, sees it and removes it once it is off air, and alex's page loses it.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/scorebug-custom-lines.ts --port=8998
 */

import { session } from '../scripts/lib';

const GAME = '2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb';
const s = await session('scorebug-custom-lines');

await s.run(async () => {
  const alex = await s.operator('alex');
  await alex.locator('.show-list li', { hasText: 'Saint Joseph' }).getByRole('button', { name: 'Activate' }).click();
  await alex.getByRole('grid', { name: 'Rundown cues' }).getByRole('row').first().waitFor();
  await alex.getByRole('link', { name: 'Scorebug' }).click();
  const slidersOf = (page: typeof alex) => page.getByRole('region', { name: 'Scorebug sliders' });
  const row = (page: typeof alex, text: string) => slidersOf(page).locator('.quick-row', { hasText: text });
  const saved = async () => (await s.world()).entities.show.find((show: { id: string }) => show.id === GAME) as { customLines: unknown[]; crew: unknown[]; rundown: unknown[] };
  const aired = async () => (await s.view('alex')).program.lower?.params;
  await slidersOf(alex).waitFor();
  const before = await saved();

  const reporting = row(alex, 'Reporting');
  const text = (await reporting.locator('.quick-value').innerText()).replace(/\s+/g, ' ').trim();
  s.check(text === 'TESSA PELOSO REPORTING', `Reporting starts on the sideline reporter (${text})`);
  await reporting.getByRole('button', { name: 'Air' }).click();
  await s.until('and airs', aired, (params) => params?.kind === 'reporting' && params.talent === 'tessa-peloso');
  const program = await s.renderer('/renderer');
  await s.waitRendered(program, { lower: 'basketball-v2/scorebug-slider' }, '/renderer draws it');
  await s.shoot(program, 'reporting-on-air');

  const officials = row(alex, 'Officials');
  s.check((await officials.innerText()).includes('The officials are not known yet'), 'before a feed names them the officials cannot air');
  const feed = (names: string[]) => s.api.game.apply({ sport: 'basketball', gameId: GAME as never, source: 'operator' as never, commands: [{ type: 'officials', names }] });
  await feed(['Ed Corliss', 'Steven Pery Jr', 'Tim Kelly']);
  await officials.getByText('STEVEN PERY JR').waitFor();
  await officials.getByRole('button', { name: 'Air' }).click();
  await s.until('named by the feed they air', aired, (params) => params?.kind === 'officials');
  const drawn = () =>
    alex.evaluate(() => {
      const layer = (window as unknown as { dtvMonitors: Record<string, { frame?: { layers: { layer: string; values: Record<string, unknown> }[] } }> }).dtvMonitors.program.frame?.layers.find((each) => each.layer === 'lower');
      return layer ? [1, 2, 3].map((n) => layer.values[`column${n}Headline`]).join() : null;
    });
  await alex.getByRole('button', { name: 'Edit officials' }).click();
  s.check((await alex.getByLabel('Official 2').inputValue()) === 'Steven Pery Jr', "the form starts on the feed's names");
  await alex.getByLabel('Official 2').fill('Steven Perry Jr');
  await alex.getByRole('button', { name: 'Save officials' }).click();
  await s.until('a correction shows on air', drawn, (names) => names === 'ED CORLISS,STEVEN PERRY JR,TIM KELLY');
  await feed(['Ed Corliss', 'Steven Pery Jr', 'Someone Else']);
  await Bun.sleep(500);
  s.check((await drawn()) === 'ED CORLISS,STEVEN PERRY JR,TIM KELLY', "and the feed's next write does not undo it");
  await s.waitRendered(program, { lower: 'basketball-v2/scorebug-slider' }, '/renderer draws the officials');
  await Bun.sleep(1500);
  await s.shoot(program, 'officials-on-air');
  await officials.scrollIntoViewIfNeeded();
  await s.shoot(alex, 'officials-row', 'section.sliders');
  await alex.getByRole('button', { name: "Use StatCrew's" }).click();
  await s.until("handed back, the feed's names air", drawn, (names) => names === 'ED CORLISS,STEVEN PERY JR,SOMEONE ELSE');

  const add = slidersOf(alex).getByRole('button', { name: 'Add' });
  s.check(await add.isDisabled(), 'Add waits for a title and a subtitle');
  await alex.getByLabel('Custom title').fill('Attendance ');
  await alex.getByLabel('Custom subtitle').fill('2,509');
  await alex.keyboard.press('Enter');
  await row(alex, 'ATTENDANCE').waitFor();
  s.check((await alex.getByLabel('Custom title').inputValue()) === '', 'the form empties once the line is saved');
  const after = await saved();
  s.check(JSON.stringify(after.customLines) === '[{"title":"Attendance","subtitle":"2,509"}]', `the server holds it (${JSON.stringify(after.customLines)})`);
  s.check(JSON.stringify([after.crew, after.rundown]) === JSON.stringify([before.crew, before.rundown]), 'and the crew and rundown are as they were');
  await row(alex, 'ATTENDANCE').getByRole('button', { name: 'Air' }).click();
  await s.until('it airs', aired, (params) => params?.kind === 'custom' && params.title === 'Attendance');

  await alex.reload();
  await row(alex, 'ATTENDANCE').waitFor();
  await s.until('after a reload it is there and still marked on air', () => row(alex, 'ATTENDANCE').getAttribute('data-pgm'), (value) => value !== null);
  s.check(await alex.getByRole('button', { name: /^Remove Custom/ }).isDisabled(), 'and cannot be removed while on air');
  await s.shoot(alex, 'after-reload');

  const sam = await s.operator('sam', 'scorebug');
  await row(sam, 'ATTENDANCE').waitFor();
  s.check(true, 'sam sees the line too');
  await row(sam, 'ATTENDANCE').getByRole('button', { name: 'Off air' }).click();
  await s.until('sam takes it off', aired, (params) => params === undefined);
  await sam.getByRole('button', { name: /^Remove Custom/ }).click();
  await row(alex, 'ATTENDANCE').waitFor({ state: 'detached' });
  s.check((await saved()).customLines.length === 0, 'removed for both, and from the server');
});
