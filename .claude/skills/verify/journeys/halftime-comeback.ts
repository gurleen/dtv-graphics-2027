#!/usr/bin/env bun
/**
 * The Halftime Comeback beside the scorebug: alex airs the scorebug with key 1, takes the slab on the
 * right, takes it off with Next, changes its side to left in the inspector and takes it again.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/halftime-comeback.ts --port=8998
 */

import { session } from '../scripts/lib';

const SLAB = 'basketball-v2/halftime-comeback';
const BUG = 'basketball-v2/scorebug';
const s = await session('halftime-comeback');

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
  await s.waitRendered(program, { bug: BUG }, 'the scorebug is on air');

  const take = async (side: 'right' | 'left', x: number) => {
    await alex.getByRole('button', { name: /^Cue to my preview/ }).click();
    await s.waitMonitor(alex, 'preview', { lower: SLAB }, `alex's preview draws it on the ${side}`);
    await alex.getByRole('button', { name: /^Take/ }).click();
    await s.waitRendered(program, { lower: SLAB, bug: BUG }, `a take airs it on the ${side} and leaves the scorebug on`);
    const written = await program.evaluate('dtvRenderer.layers().lower.written.values.blockX');
    s.check(written === x, `the renderer stands it at x ${x} (${written})`);
    await Bun.sleep(800);
    await s.shoot(program, side);
    await alex.getByRole('button', { name: /^Next/ }).click();
    await s.waitRendered(program, { lower: 'empty', bug: BUG }, 'Next fades it off');
  };

  await rows.filter({ hasText: 'Halftime comeback' }).click();
  await s.shoot(alex, 'inspector');
  await take('right', 1224);
  await alex.getByLabel(/^side/i).first().click();
  await alex.getByRole('option', { name: /^left$/i }).click();
  await alex.getByRole('button', { name: 'Save', exact: true }).click();
  await rows.filter({ hasText: 'Halftime comeback · left' }).waitFor();
  await take('left', 96);
});
