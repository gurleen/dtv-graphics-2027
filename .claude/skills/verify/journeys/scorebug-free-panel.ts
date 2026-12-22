#!/usr/bin/env bun
/**
 * The free panel on the Scorebug page: with no active game there is none; with the seeded
 * basketball game alex airs and clears both graphics by button and by key, and the Show page's
 * panel agrees; then key 2 airs the wrestling dual's Score to Break from its console. Program is read over the
 * API, not from the monitors, so this runs without signed scenes.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/scorebug-free-panel.ts --port=8998
 */

import { session } from '../scripts/lib';

const BASKETBALL = '2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb';
const DUAL = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const s = await session('scorebug-free-panel');

await s.run(async () => {
  const alex = await s.operator('alex', 'scorebug');
  const button = (label: RegExp) => alex.locator('.free-button').filter({ has: alex.locator('.free-label', { hasText: label }) });
  /** Program over the API carries exactly these graphics, and exactly their buttons are marked on air. */
  const onAir = async (what: string, want: Readonly<Record<string, RegExp>>) => {
    const graphics = Object.keys(want).sort().join();
    await s.until(`${what}: program is ${graphics || 'empty'}`, async () => Object.values((await s.view('alex')).program).map((slot) => String(slot?.graphic)).sort().join(), (seen) => seen === graphics);
    const labels = Object.values(want);
    await s.until(
      `${what}: data-pgm agrees`,
      () => alex.locator('.free-button[data-pgm] .free-label').allInnerTexts(),
      (texts) => texts.length === labels.length && labels.every((label) => texts.some((text) => label.test(text))),
    );
  };
  const go = async (page: 'Show' | 'Scorebug') => {
    await alex.getByRole('link', { name: page, exact: true }).click();
    await alex.locator('.free-button').first().waitFor();
  };

  await alex.getByText('No game is active').waitFor();
  s.check((await alex.locator('.free-button').count()) === 0, 'with no active game the Scorebug page has no free panel');
  await alex.keyboard.press('Digit1');
  await s.shoot(alex, 'no-game');

  await s.command({ type: 'activate', game: BASKETBALL as never });
  await alex.locator('.scorebug-page .free-button').first().waitFor();
  const bug = { 'basketball-v2/scorebug': /^Scorebug/ };
  const toBreak = { 'basketball-v2/score-to-break': /^Score to break/i };
  await onAir('nothing pressed', {});
  s.check((await alex.getByRole('button', { name: /^Keys/ }).count()) === 0, 'the panel offers no list of keys that do nothing here');
  await s.shoot(alex, 'basketball-off');

  await button(/^Scorebug/).click();
  await onAir('Scorebug button', bug);
  await s.shoot(alex, 'basketball-scorebug-on');
  await go('Show');
  await onAir('the Show page after it', bug);
  await button(/^Scorebug/).click();
  await onAir('off again from the Show page', {});
  await go('Scorebug');
  await button(/^Score to break/i).click();
  await onAir('Score to Break button', toBreak);
  await button(/^Score to break/i).click();
  await onAir('Score to Break button again', {});
  await button(/^Scorebug/).click();
  await onAir('Scorebug button', bug);
  await button(/^Scorebug/).click();
  await onAir('Scorebug button again', {});

  await alex.evaluate('document.activeElement && document.activeElement.blur()');
  for (const [key, want] of [['Digit1', bug], ['Digit2', toBreak]] as const) {
    await alex.keyboard.press(key);
    await onAir(`${key}`, want);
    await alex.keyboard.press(key);
    await onAir(`${key} again`, {});
  }
  const field = alex.locator('.custom-slider input').first();
  await field.fill('');
  await field.press('Digit1');
  s.check((await field.inputValue()) === '1', 'typing 1 in a field types it');
  await onAir('typing 1 in a field', {});
  await field.fill('');

  await s.command({ type: 'activate', game: DUAL as never });
  await alex.locator('.wrestling-page .free-button').first().waitFor();
  s.log(`     dual's buttons: ${JSON.stringify(await alex.locator('.free-button').allInnerTexts())}`);
  await s.shoot(alex, 'wrestling-off');
  await alex.evaluate('document.activeElement && document.activeElement.blur()');
  await alex.keyboard.press('Digit2');
  await onAir("the dual's 2", { 'wrestling-v2/score-to-break': /^Score to break/i });
  await s.shoot(alex, 'wrestling-on');
  await alex.keyboard.press('Digit2');
  await onAir("the dual's 2 again", {});
});
