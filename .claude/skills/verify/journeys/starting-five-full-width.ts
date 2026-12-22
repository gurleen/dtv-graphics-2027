#!/usr/bin/env bun
/**
 * The full-width Starting Five over a scorebug: alex airs the scorebug with key 1, takes the
 * graphic from the rundown, and the scorebug leaves with it on /renderer and on the server. Next
 * changes to the other team and Next again takes it off.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/starting-five-full-width.ts --port=8998
 */

import { session } from '../scripts/lib';

const FULL = 'basketball-v2/starting-five-full-width';
const s = await session('starting-five-full-width');

await s.run(async () => {
  const alex = await s.operator('alex');
  const activate = alex.locator('.show-list li', { hasText: 'Saint Joseph' }).getByRole('button', { name: 'Activate' });
  const rows = alex.getByRole('grid', { name: 'Rundown cues' }).getByRole('row');
  await Promise.race([activate.waitFor(), rows.first().waitFor()]);
  if (await activate.isVisible()) await activate.click();
  await rows.first().waitFor();
  const program = await s.renderer('/renderer');

  await alex.evaluate('document.activeElement && document.activeElement.blur()');
  await alex.keyboard.press('Digit1');
  await s.waitRendered(program, { bug: 'basketball-v2/scorebug' }, 'the scorebug is on air');

  await rows.filter({ hasText: 'full width' }).click();
  await s.shoot(alex, 'inspector');
  await alex.getByRole('button', { name: /^Cue to my preview/ }).click();
  await s.waitMonitor(alex, 'preview', { lower: FULL }, "alex's preview draws the full-width starting five");
  await alex.getByRole('button', { name: /^Take/ }).click();
  await s.waitRendered(program, { lower: FULL, bug: 'empty' }, 'a take puts it on program /renderer and takes the scorebug off');
  const view = await s.view('alex');
  s.check(view.program.lower?.graphic === FULL && !view.program.bug, 'the server has it on program and no scorebug');
  await Bun.sleep(2200);
  await s.shoot(program, 'first-team');

  await alex.getByRole('button', { name: /^Next/ }).click();
  await program.waitForFunction('dtvRenderer.layers().lower.phase === "on" && dtvRenderer.layers().lower.written.step === 1');
  s.check((await s.view('alex')).program.lower?.step === 1, 'Next changes to the other team');
  await s.shoot(program, 'second-team');
  await alex.getByRole('button', { name: /^Next/ }).click();
  await s.waitRendered(program, { lower: 'empty' }, 'Next again takes it off air');
});
