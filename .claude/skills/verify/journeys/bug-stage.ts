#!/usr/bin/env bun
/**
 * The bug's stage is the operator's switch: alex puts 157 on the mat, starts the clock and scores, and the bout
 * scorebug still reads up next. Live takes it to the bout and Up next takes
 * it back.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/bug-stage.ts --port=8998
 */

import { session } from '../scripts/lib';

const GAME = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const s = await session('bug-stage');

const dual = async () => {
  const live = await s.live(GAME);
  if (live.sport !== 'wrestling') throw new Error(`${GAME} is not a dual`);
  return live;
};

await s.run(async () => {
  const alex = await s.operator('alex');
  await alex.locator('.show-list li', { hasText: 'Lehigh' }).getByRole('button', { name: 'Activate' }).click();
  await s.until('the dual is active', async () => (await s.view('alex')).game?.id, (id) => id === GAME);
  await alex.getByRole('link', { name: 'Scorebug' }).click();
  const lineup = alex.getByRole('region', { name: 'Lineup' });
  await lineup.waitFor();
  await lineup.locator('.lineup-row[data-weight="157"]').getByRole('button', { name: 'Put 157 on the mat' }).click();
  await s.until('157 is on the mat', dual, (live) => live.current === '157');

  const bout = alex.getByRole('region', { name: 'Bout' });
  const segment = (name: string) => bout.locator('.segment', { hasText: new RegExp(`^${name}$`) });
  const bugCue = alex.locator('.quick-row', { has: alex.locator('.quick-name', { hasText: /^Bout scorebug/ }) }).locator('.quick-value');
  await bout.getByRole('button', { name: 'Start' }).click();
  await bout.getByRole('group', { name: 'Score DREX by hand' }).getByRole('button', { name: '+2' }).click();
  await s.until('the clock runs and DREX has 2', dual, (live) => live.clock.running && live.bouts['157'].score.home === 2);
  s.check(!(await dual()).bouts['157'].started, 'a clock start and a score leave the bout up next');
  await s.until('the bout scorebug cue still reads up next', () => bugCue.innerText(), (text) => /UP NEXT/i.test(text));
  s.check((await segment('Up next').getAttribute('data-selected')) !== null, 'the switch shows Up next');
  await s.shoot(alex, 'up-next-while-running');

  await segment('Live').click();
  await s.until('the bout is live over the API', dual, (live) => live.bouts['157'].started);
  await s.until('the bout scorebug cue reads the bout', () => bugCue.innerText(), (text) => !/UP NEXT/i.test(text) && /KESSLER/i.test(text));
  await s.shoot(alex, 'live');

  await segment('Up next').click();
  await s.until('the bout is back to up next', dual, (live) => !live.bouts['157'].started);
  await s.until('the cue reads up next again', () => bugCue.innerText(), (text) => /UP NEXT/i.test(text));
});
