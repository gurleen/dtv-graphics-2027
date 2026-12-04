#!/usr/bin/env bun
/**
 * Off the mat: alex puts 157 on the mat, scores it and starts the clock, then takes it off with no result. The clock
 * stops, the bout keeps its score, the panel shows no bout, and 157 goes back on from its row with that score.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/off-the-mat.ts --port=8998
 */

import { session } from '../scripts/lib';

const GAME = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const s = await session('off-the-mat');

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
  const row = lineup.locator('.lineup-row[data-weight="157"]');

  await row.getByRole('button', { name: 'Put 157 on the mat' }).click();
  await s.until('157 is on the mat', dual, (live) => live.current === '157');
  const bout = alex.getByRole('region', { name: 'Bout' });
  await bout.getByRole('group', { name: 'Score DREX by hand' }).getByRole('button', { name: '+2' }).click();
  await s.until('the scoreboard says 2 for DREX', dual, (live) => live.bouts['157'].score.home === 2);
  await bout.getByRole('button', { name: 'Start' }).click();
  await s.until('the clock runs', dual, (live) => live.clock.running);
  await s.shoot(alex, 'on-the-mat');

  await bout.getByRole('button', { name: 'Off the mat' }).click();
  await s.until('no bout is on the mat', dual, (live) => live.current === null);
  const off = await dual();
  s.check(!off.clock.running, 'taking the bout off stops the clock');
  s.check(off.bouts['157'].score.home === 2 && off.bouts['157'].result === null, `157 keeps its score and has no result (${JSON.stringify(off.bouts['157'].score)})`);
  await s.until('the panel says no bout is on the mat', () => bout.locator('.panel-header h2').innerText(), (text) => /^no bout on the mat$/i.test(text));
  s.check((await row.getAttribute('data-free')) !== null, 'the 157 row can be put on the mat again');
  await s.shoot(alex, 'off-the-mat');

  await row.getByRole('button', { name: 'Put 157 on the mat' }).click();
  await s.until('157 is back on the mat', dual, (live) => live.current === '157');
  const back = await dual();
  s.check(back.bouts['157'].score.home === 2, 'back on the mat, 157 still has its score');
  await s.shoot(alex, 'back-on-the-mat');
});
