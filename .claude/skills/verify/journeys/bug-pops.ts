#!/usr/bin/env bun
/**
 * Bug pops: alex puts 157 on the mat and uses the Bug pops panel under the bout. The cue row reads what each pop
 * will say as the side and pop change (wrestler, stalling once Brooks has a warning, a challenge and its ruling,
 * custom text), and Air puts the
 * pop on the program's lower layer with the params the panel built.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/bug-pops.ts --port=8998
 */

import { session } from '../scripts/lib';

const GAME = '2026-27/2026-12-05/lehigh-wr.at.drexel-wr';
const s = await session('bug-pops');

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

  const pops = alex.getByRole('region', { name: 'Bug pops' });
  const kind = (name: string) => pops.locator('.pop-kind', { hasText: new RegExp(`^${name}$`) });
  const side = (name: string) => pops.locator('.segment', { hasText: name });
  const value = pops.locator('.quick-value');
  await s.until('the panel offers LEH KESSLER and DREX BROOKS', () => pops.locator('header .segment').allInnerTexts(), (texts) => texts.join() === 'LEH KESSLER,DREX BROOKS');
  await s.until('the wrestler pop reads Kessler', () => value.innerText(), (text) => /KESSLER/i.test(text));
  await s.shoot(alex, 'wrestler-pop', 'section.pops');

  const bout = alex.getByRole('region', { name: 'Bout' });
  await bout.getByRole('group', { name: 'DREX stall warnings' }).getByRole('button').last().click();
  await s.until('Brooks has a stall warning', dual, (live) => live.bouts['157'].stalls.home === 1);
  await side('DREX BROOKS').click();
  await kind('Stalling').click();
  await s.until('the stalling pop names Brooks', () => value.innerText(), (text) => /BROOKS/i.test(text) && /stall/i.test(text));

  await kind('Challenge').click();
  await s.until('the challenge pop reads a Drexel takedown challenge', () => value.innerText(), (text) => /BROOKS should be awarded a takedown/i.test(text));
  await pops.locator('.segment', { hasText: 'Overturned' }).click();
  await s.until('the overturned ruling says Drexel keeps its challenge', () => value.innerText(), (text) => /keeps its challenge/i.test(text));
  await s.shoot(alex, 'challenge-overturned', 'section.pops');

  await kind('Custom').click();
  s.check(!(await pops.getByRole('button', { name: 'Air' }).isEnabled()), 'a custom pop with no title cannot air');
  await pops.getByRole('textbox', { name: 'Title' }).fill('Senior night');
  await s.until('the custom pop reads its title', () => value.innerText(), (text) => /SENIOR NIGHT/i.test(text));

  await kind('Wrestler').click();
  await side('LEH KESSLER').click();
  await pops.getByRole('button', { name: 'Air' }).click();
  await s.until('the wrestler pop is on program', async () => (await s.view('alex')).program.lower, (slot) => slot?.graphic === 'wrestling-v2/bout-pop' && JSON.stringify(slot.params).includes('"side":"away"'));
  await s.until('the pop row is marked on program', () => pops.locator('.quick-row').getAttribute('data-pgm'), (attr) => attr !== null);
  await s.shoot(alex, 'pop-on-air');
});
