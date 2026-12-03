#!/usr/bin/env bun
/**
 * The wrestling console: alex activates the seeded Lehigh at Drexel dual and opens Scorebug.
 * The start weight renumbers the lineup, a wrestler and a rank are chosen and survive a
 * reload, 157 goes on the mat from its row, and a hand-scored change is held in Call mode
 * until T calls it a takedown. Another held change airs by itself when its hold runs out,
 * Direct airs at once, the bands swap, riding time ticks with the clock, the proposed result
 * is confirmed and Next bout moves on. The Show page's score bar shows the dual. Each step is
 * read on the page and back over @dtv/api.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8992
 *   .claude/skills/verify/journeys/wrestling-console.ts --port=8992
 */

import { join } from 'node:path';
import type * as Domain from '@dtv/domain';
import { ROOT, session } from '../scripts/lib';

const { wrestling } = (await import(Bun.resolveSync('@dtv/domain', join(ROOT, 'apps/controller/scripts')))) as typeof Domain;

const GAME = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const WHITLOCK = 'drexel-wr@2026-27/whitlock-owen';
const s = await session('wrestling-console');

const dual = async () => {
  const live = await s.live(GAME);
  if (live.sport !== 'wrestling') throw new Error(`${GAME} is not a dual`);
  return live;
};

await s.run(async () => {
  const alex = await s.operator('alex');
  const activate = alex.locator('.show-list li', { hasText: 'Lehigh' }).getByRole('button', { name: 'Activate' });
  await activate.click();
  await s.until('the dual is active', async () => (await s.view('alex')).game?.id, (id) => id === GAME);

  await alex.getByRole('link', { name: 'Scorebug' }).click();
  const lineup = alex.getByRole('region', { name: 'Lineup' });
  await lineup.waitFor();
  const row = (weight: string) => lineup.locator(`.lineup-row[data-weight="${weight}"]`);
  const ord = (weight: string) => row(weight).locator('.ord').innerText();
  s.check((await ord('133')) === '1' && (await ord('125')) === '10', `the seeded start weight 133 is bout 1 and 125 bout 10 (${await ord('133')}, ${await ord('125')})`);
  await s.shoot(alex, 'lineup-from-133');

  await alex.getByTestId('start-weight').click();
  await alex.getByRole('option', { name: '157', exact: true }).click();
  await s.until('the start weight is 157 over the API', async () => (await dual()).startWeight, (weight) => weight === '157');
  await s.until('157 is bout 1 and 133 bout 8', async () => [await ord('157'), await ord('133')].join(), (text) => text === '1,8');
  await s.shoot(alex, 'lineup-from-157', 'section.lineup');
  await alex.getByTestId('start-weight').click();
  await alex.getByRole('option', { name: '133', exact: true }).click();
  await s.until('the start weight is back to 133', async () => (await dual()).startWeight, (weight) => weight === '133');

  await row('125').locator('.picker-button').nth(1).click();
  const options = await alex.getByRole('option').allInnerTexts();
  s.check(options[1]?.startsWith('Okafor') === true, `the 125 DREX picker lists the 125 wrestler first (${options.slice(0, 3).join(' | ')})`);
  await alex.getByRole('option', { name: /^Whitlock/ }).click();
  await s.until('Whitlock wrestles 125 for Drexel over the API', async () => (await dual()).bouts['125'].home, (player) => player === WHITLOCK);
  await s.until('the picker shows Whitlock', () => row('125').locator('.picker-button').nth(1).innerText(), (text) => text === 'WHITLOCK');
  const rank = row('125').getByRole('textbox', { name: '125 DREX rank' });
  await rank.fill('12');
  await rank.press('Enter');
  await s.until('Whitlock is ranked 12 in the World', async () => (await s.world()).entities.player.find((each) => each.id === WHITLOCK)?.rank, (value) => value === 12);
  const locks = (await s.world()).locks.player[WHITLOCK] ?? [];
  s.check(locks.some((lock) => lock.field === 'rank'), `the manual edit locks the rank against imports (${JSON.stringify(locks)})`);
  await alex.reload();
  await lineup.waitFor();
  await s.until('after a reload the picker shows Whitlock', () => row('125').locator('.picker-button').nth(1).innerText(), (text) => text === 'WHITLOCK');
  await s.until('after a reload the rank shows 12', () => row('125').getByRole('textbox', { name: '125 DREX rank' }).inputValue(), (text) => text === '12');
  await s.shoot(alex, 'whitlock-ranked-after-reload', 'section.lineup');

  const box = (await row('157').boundingBox())!;
  await alex.mouse.click(box.x + box.width - 12, box.y + box.height / 2);
  await s.until('157 is on the mat with a fresh clock', dual, (live) => live.current === '157' && live.phase === 'live' && live.period === 1 && live.clock.remainingMs === 180_000);
  const bout = alex.getByRole('region', { name: 'Bout' });
  await s.until('the bout panel names the bout', () => bout.locator('.panel-header h2').innerText(), (text) => /157 lbs · KESSLER v BROOKS/i.test(text));
  s.check((await row('157').getAttribute('data-current')) !== null, 'the 157 row is marked on the mat');

  await bout.getByRole('group', { name: 'Score DREX by hand' }).getByRole('button', { name: '+3' }).click();
  await s.until('the scoreboard says 3 and the change is held', dual, (live) => live.bouts['157'].score.home === 3 && live.bouts['157'].held.length === 1);
  await s.until('the console shows 0 on air beside scoreboard 3', async () => [await alex.getByTestId('aired-home').innerText(), await alex.getByTestId('board-home').innerText()].join('|'), (text) => text === '0| · scoreboard 3');
  const held = bout.locator('.held-card');
  const calls = await held.getByRole('button').allInnerTexts();
  s.check(JSON.stringify(calls.map((text) => text.replace(/\s+/g, ' ').trim())) === JSON.stringify(['Takedown T', 'Near Fall N', 'No call Space']), `a +3 is offered the calls that score 3 (${JSON.stringify(calls)})`);
  await s.shoot(alex, 'held-takedown');

  await alex.keyboard.press('t');
  await s.until('T airs it as a takedown', dual, (live) => live.lastAired?.call === 'takedown' && live.lastAired.points === 3 && live.bouts['157'].held.length === 0);
  await s.until('3 is on air', () => alex.getByTestId('aired-home').innerText(), (text) => text === '3');

  await bout.getByRole('group', { name: 'Score LEH by hand' }).getByRole('button', { name: '+2' }).click();
  await s.until('LEH +2 is held', dual, (live) => live.bouts['157'].held.some((each) => each.side === 'away' && each.points === 2));
  await s.until('the held card counts down', () => held.locator('.held-head .muted').innerText(), (text) => /in [1-5] s/.test(text));
  await s.shoot(alex, 'held-counting-down', 'section.bout');
  await s.until('with no call it airs by itself when the hold runs out', () => alex.getByTestId('aired-away').innerText(), (text) => text === '2');
  s.check((await held.count()) === 0, 'the held card is gone');
  s.check(wrestling.airedScore(await dual(), '157', Date.now()).away === 2, 'the API derives 2 on air for LEH too');

  await bout.getByRole('group', { name: 'Score LEH by hand' }).getByRole('button', { name: '+1' }).click();
  await s.until('LEH +1 is held in Call mode', dual, (live) => live.bouts['157'].held.length === 1);
  await bout.locator('.segment', { hasText: 'Direct' }).click();
  await s.until('Direct airs what was held', dual, (live) => live.scoring.mode === 'direct' && live.bouts['157'].held.length === 0 && live.lastAired?.side === 'away');
  await bout.getByRole('group', { name: 'Score DREX by hand' }).getByRole('button', { name: '+1' }).click();
  await s.until('in Direct a change airs at once', dual, (live) => live.bouts['157'].score.home === 4 && live.bouts['157'].held.length === 0 && live.lastAired?.side === 'home' && live.lastAired.call === null);
  await s.until('the console shows 4 on air and nothing held', async () => `${await held.count()}|${await alex.getByTestId('aired-home').innerText()}`, (text) => text === '0|4');
  await s.shoot(alex, 'direct-mode', 'section.bout');

  await bout.getByRole('button', { name: /Swap bands/ }).click();
  await s.until('the bands swap over the API', async () => (await dual()).redSide, (side) => side === 'home');
  await s.until('Drexel wears red on the console', () => bout.locator('.side-card[data-side="home"]').getAttribute('data-band'), (band) => band === 'red');

  await bout.locator('.segment', { hasText: 'DREX on top' }).click();
  await bout.getByRole('button', { name: 'Start' }).click();
  await s.until('the clock runs with Drexel on top', dual, (live) => live.clock.running && live.bouts['157'].riding.top === 'home');
  const riding = alex.getByTestId('riding');
  await s.until('riding time ticks on the console', () => riding.innerText(), (text) => /^0:0[3-9] DREX$/.test(text));
  await s.shoot(alex, 'riding-time', 'section.bout');
  await bout.getByRole('button', { name: 'Stop' }).click();
  await s.until('the clock stops', dual, (live) => !live.clock.running);
  const banked = wrestling.ridingAt(await dual(), '157', Date.now());
  s.check(banked.leader === 'home' && banked.ms >= 3000, `the API has Drexel riding ${banked.ms} ms`);

  const confirm = bout.getByRole('button', { name: /^Confirm DEC 4-3/ });
  s.check((await confirm.innerText()).includes('DREX +3'), `the proposal is DEC 4-3 for Drexel (${await confirm.innerText()})`);
  await confirm.click();
  await s.until('the result is confirmed over the API', dual, (live) => live.bouts['157'].result?.type === 'decision' && live.bouts['157'].result.winner === 'home');
  await s.until('the dual score is LEH 0 · DREX 3', () => alex.getByTestId('dual-score').innerText(), (text) => text === 'LEH 0 · DREX 3');
  await s.until('the lineup row shows the result', () => row('157').locator('.result').innerText(), (text) => text === 'DREX +3');
  await s.shoot(alex, 'result-confirmed');

  await bout.getByRole('button', { name: 'Undo' }).click();
  await s.until('Undo takes the result back', dual, (live) => live.bouts['157'].result === null);
  await s.until('the dual score returns to 0-0', () => alex.getByTestId('dual-score').innerText(), (text) => text === 'LEH 0 · DREX 0');
  await bout.getByRole('button', { name: /^Confirm DEC 4-3/ }).click();
  await s.until('confirmed again', dual, (live) => live.bouts['157'].result?.type === 'decision');

  const cues = alex.getByRole('region', { name: 'Wrestling graphics' });
  s.log(`     cue rows: ${JSON.stringify((await cues.locator('.quick-row').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ')))}`);
  await cues.locator('.quick-row', { hasText: 'Bout scorebug' }).getByRole('button', { name: 'Air' }).click();
  await s.until('Air puts the bout scorebug on the bug layer', async () => (await s.view('alex')).program.bug?.graphic, (graphic) => graphic === 'wrestling-v2/bout-scorebug');
  await cues.locator('.quick-row', { hasText: 'Bout result' }).getByRole('button', { name: 'Preview' }).click();
  await s.until('Preview puts the bout result in my preview', async () => (await s.view('alex')).preview.lower?.graphic, (graphic) => graphic === 'wrestling-v2/bout-result');
  await alex.getByRole('button', { name: 'Take' }).click();
  await s.until('Take puts it on program', async () => (await s.view('alex')).program.lower?.graphic, (graphic) => graphic === 'wrestling-v2/bout-result');
  await s.until('the rows show PGM', async () => (await cues.locator('.quick-row[data-pgm]').allInnerTexts()).length, (count) => count === 2);
  await s.shoot(alex, 'cues-on-air');

  await bout.getByRole('button', { name: /^Next bout · 165/ }).click();
  await s.until('Next bout puts 165 on the mat with a fresh clock', dual, (live) => live.current === '165' && live.period === 1 && live.clock.remainingMs === 180_000 && !live.clock.running);
  await s.until('the bout panel moves to 165', () => bout.locator('.panel-header h2').innerText(), (text) => text.includes('165 lbs'));
  await bout.locator('.segment', { hasText: 'Call' }).click();
  await s.until('back in Call mode', async () => (await dual()).scoring.mode, (mode) => mode === 'call');
  await bout.getByRole('group', { name: 'Score LEH by hand' }).getByRole('button', { name: '+1' }).click();
  await s.until('LEH +1 is held on 165', dual, (live) => live.bouts['165'].held.length === 1);
  await s.until('the console shows its card', () => held.count(), (count) => count === 1);
  await alex.keyboard.press('Space');
  await s.until('Space airs it with no call', dual, (live) => live.bouts['165'].held.length === 0 && live.lastAired?.call === null && live.lastAired.points === 1);
  await bout.getByRole('button', { name: /^5 s/ }).click();
  await alex.getByRole('option', { name: '10 s' }).click();
  await s.until('the hold time is 10 s', async () => (await dual()).scoring.holdMs, (ms) => ms === 10_000);
  await bout.getByRole('group', { name: 'Score LEH by hand' }).getByRole('button', { name: '+2' }).click();
  await s.until('LEH +2 is held on 165', dual, (live) => live.bouts['165'].held.length === 1);
  await s.shoot(alex, 'next-bout-held');

  await alex.getByRole('link', { name: 'Show' }).click();
  const bar = alex.locator('footer.scorebar[aria-label="Dual"]');
  await bar.waitFor();
  await s.until('the score bar shows the dual score, weight and a held change', async () =>
    [await alex.getByTestId('dual-away').innerText(), await alex.getByTestId('dual-home').innerText(), await alex.getByTestId('bout-weight').innerText(), await alex.getByTestId('bout-away').innerText(), await alex.getByTestId('held-count').innerText()].join('|'),
    (text) => text === '0|3|165 lbs|1|1 held');
  await s.shoot(alex, 'show-scorebar');
  await s.shoot(alex, 'show-scorebar-close', 'footer.scorebar');

  await alex.getByRole('link', { name: 'Scorebug' }).click();
  await bout.waitFor();
  await alex.getByTestId('period').click();
  await alex.getByRole('option', { name: '2nd' }).click();
  await s.until('the period select sets the 2nd with its 2:00 clock', dual, (live) => live.period === 2 && live.clock.remainingMs === 120_000);
  await bout.getByRole('button', { name: 'Fall · LEH' }).click();
  const time = alex.getByRole('textbox', { name: 'Match time' });
  s.check((await time.inputValue()) === '3:00', `the fall time is prefilled with the match time wrestled (${await time.inputValue()})`);
  await time.fill('4:12');
  await s.shoot(alex, 'fall-dialog', 'section.bout');
  await alex.getByRole('button', { name: 'Confirm fall' }).click();
  await s.until('a fall at 4:12 for Lehigh is the result', dual, (live) => JSON.stringify(live.bouts['165'].result) === JSON.stringify({ type: 'fall', winner: 'away', atMs: 252_000 }));
  await s.until('the dual score is LEH 6 · DREX 3', () => alex.getByTestId('dual-score').innerText(), (text) => text === 'LEH 6 · DREX 3');
  await s.shoot(alex, 'fall-confirmed');
});
