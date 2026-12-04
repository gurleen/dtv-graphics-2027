#!/usr/bin/env bun
/**
 * The AllSport tab with a wrestling dual: the game list offers it, the hint and the Score label describe wrestling,
 * the StatCrew tab does not list it, and the feed started on a pseudo-terminal that plays a wrestling console holds
 * clock, score and riding, and writes the bout clock, period and bout score. Stop hands authority back.
 * Screenshots go to build/controller/tools/ as well as the evidence folder.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/allsport-wrestling.ts --port=8998
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { encodeCgMessage } from '../../../../packages/live-allsport/src/cg';
import { wrestlingCgText } from '../../../../packages/live-allsport/src/wrestling-cg';
import { openConsole } from '../../../../packages/live-allsport/scripts/console';
import { ROOT, session } from '../scripts/lib';

const GAME = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const SHOTS = join(ROOT, 'build/controller/tools');
mkdirSync(SHOTS, { recursive: true });
const s = await session('allsport-wrestling');
const fake = await openConsole();

await s.run(async () => {
  const alex = await s.operator('alex', 'show');
  const shoot = async (name: string) => {
    await s.shoot(alex, name);
    await alex.screenshot({ path: join(SHOTS, `${name}.png`) });
  };
  const live = async () => {
    const state = await s.live(GAME);
    return state.sport === 'wrestling' ? state : null;
  };
  const log = () => alex.getByRole('log', { name: 'AllSport log' }).innerText();

  await alex.goto(`${s.origin}/#/tools/statcrew`);
  await alex.getByRole('button', { name: /Game/ }).click();
  s.check((await alex.getByRole('option', { name: /Lehigh/ }).count()) === 0, 'the StatCrew game list leaves out the wrestling dual');
  await alex.keyboard.press('Escape');

  await alex.goto(`${s.origin}/#/tools/allsport`);
  await alex.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
  await alex.getByRole('button', { name: /Game/ }).click();
  await alex.getByRole('option', { name: /Lehigh at Drexel/ }).click();
  s.check((await alex.getByText(/bout clock, period and riding time/).count()) === 1, 'the hint describes the wrestling feed');
  s.check((await alex.getByRole('checkbox', { name: 'Score', exact: true }).count()) === 1, 'the Score switch drops possession for wrestling');
  await shoot('allsport-wrestling-stopped');

  await alex.getByRole('combobox', { name: 'Port' }).fill(fake.path);
  await alex.keyboard.press('Tab');
  await alex.getByRole('button', { name: /^(Start|Restart)$/ }).click();
  await alex.getByRole('status').filter({ hasText: /Running since \d\d:\d\d:\d\d/ }).waitFor();
  await s.until('the log shows the handover', log, (text) => /handed clock, score, and riding to allsport/.test(text) && /at 9600 baud, cg format/.test(text));
  await s.until('the feed holds the three groups', live, (state) => state?.authority.clock === 'allsport' && state.authority.score === 'allsport' && state.authority.riding === 'allsport');

  await s.api.game.apply({ sport: 'wrestling', gameId: GAME as never, source: 'operator' as never, commands: [{ type: 'current', weight: '125' }] });
  // The advantage time rises a second a frame, which is how the board reads home as on top.
  let advantage = 1;
  const send = () =>
    fake.sendBytes(encodeCgMessage(wrestlingCgText({ clock: '2:30', clockStopped: ' ', scoreHome: '3', scoreAway: '1', period: '2', advantage: `0:${String(advantage++ % 60).padStart(2, '0')}`, advantageHome: '<' })));
  const timer = setInterval(send, 500);
  send();
  await s.until('the bout clock, period and bout score are on the game', live, (state) => state?.period === 2 && state.clock.running && state.bouts['125'].score.home === 3);
  s.check((await live())!.bouts['125'].score.away === 1, 'the bout score is 3-1');
  await s.until('home is on top', live, (state) => state?.bouts['125'].riding.top === 'home');
  await s.until('the log has the clock start', log, (text) => /clock started at 2:\d\d/.test(text) && /home on top/.test(text));
  await shoot('allsport-wrestling-running');

  clearInterval(timer);
  await alex.getByRole('button', { name: 'Stop' }).click();
  await alex.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
  await s.until('authority is back with the operator', live, (state) => state?.authority.clock === 'operator' && state.authority.score === 'operator' && state.authority.riding === 'operator');
  await shoot('allsport-wrestling-stopped-after');
  fake.close();
});
