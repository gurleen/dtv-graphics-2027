#!/usr/bin/env bun
/**
 * The sliders on the Scorebug page that read the live game. Alex airs On the floor and makes a
 * substitution one tap at a time: four picks stay off air, the fifth puts the new player on the same
 * slot, and Starters puts the first five back. While StatCrew holds the stats the floor is its to say.
 * Then alex swaps a stat in the team comparison, takes it, and a rebound moves the figure on air; airs a
 * head to head of the last player picked on each team; and types Reed's height and weight on the Data
 * page, which gives his bio something to show. Each step is read on the page, in the live game or the
 * World over @dtv/api, and in the program monitor's bound values.
 *
 * Set over the API, as the page has no way to: a sixth Drexel player, StatCrew's hold on the stats, and
 * the rebound a feed would send.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/scorebug-sliders.ts --port=8998
 */

import { session } from '../scripts/lib';

const GAME = '2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb';
const REED = 'drexel-mbb@2026-27/reed-josh';
const BENCH = 'drexel-mbb@2026-27/verify-bench';
const ON_FLOOR = 'basketball-v2/scorebug-on-floor';
const TEAM_STATS = 'basketball-v2/scorebug-team-stats';
const HEAD_TO_HEAD = 'basketball-v2/scorebug-head-to-head';
const PLAYER = 'basketball-v2/scorebug-player';
const s = await session('scorebug-sliders');

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const onCourt = async (): Promise<readonly string[]> => {
  const live = await s.live(GAME);
  return live.sport === 'basketball' ? live.onCourt.home : [];
};
const apply = (...commands: object[]) => s.api.game.apply({ sport: 'basketball', gameId: GAME as never, source: 'operator' as never, commands: commands as never });

await s.run(async () => {
  const world = await s.world();
  const reed = world.entities.player.find((player: { id: string }) => player.id === REED)!;
  await s.api.data.apply({
    origin: 'manual' as never,
    basis: world.revision,
    edits: [{ op: 'put', kind: 'player', value: { ...reed, id: BENCH as never, jersey: '3', firstName: 'Verify', lastName: 'Bench', sourceKey: null } }],
  });

  const alex = await s.operator('alex');
  const activate = alex.locator('.show-list li', { hasText: 'Saint Joseph' }).getByRole('button', { name: 'Activate' });
  const rows = alex.getByRole('grid', { name: 'Rundown cues' }).getByRole('row');
  await Promise.race([activate.waitFor(), rows.first().waitFor()]);
  if (await activate.isVisible()) await activate.click();
  await rows.first().waitFor();
  await alex.getByRole('link', { name: 'Scorebug' }).click();

  const sliders = alex.getByRole('region', { name: 'Scorebug sliders' });
  const players = alex.getByRole('region', { name: 'Players' });
  await sliders.waitFor();
  const programValues = () =>
    alex.evaluate(() => {
      const layer = (window as unknown as { dtvMonitors: Record<string, { frame?: { layers: { layer: string; values: Record<string, unknown> }[] } }> }).dtvMonitors.program.frame?.layers.find((each) => each.layer === 'lower');
      return layer?.values ?? null;
    });
  const program = async () => (await s.view('alex')).program.lower;
  const fiveOnAir = (values: Record<string, unknown> | null) => [1, 2, 3, 4, 5].map((n) => values?.[`homePlayer${n}Name`]);

  const floor = sliders.getByRole('region', { name: 'On the floor' });
  const drexel = players.locator('.roster', { hasText: 'DREX' });
  const floorText = () => drexel.locator('.floor-text').innerText();
  const toggle = (name: string) => drexel.getByRole('button', { name: new RegExp(`${name} on the floor$`) });
  s.check((await floorText()) === '5 on the floor', `the seed's five are on the floor (${await floorText()})`);
  await floor.locator('.quick-row').getByRole('button', { name: 'Air' }).click();
  await s.until('program holds On the floor', async () => (await program())?.graphic, (graphic) => graphic === ON_FLOOR);
  await s.until('and binds Reed among Drexel’s five', programValues, (values) => fiveOnAir(values).includes('REED'));
  const slot = (await program())!.id;

  await toggle('Reed').click();
  await s.until('Reed off leaves four picks', floorText, (text) => text === '4 picked, 1 to go');
  await s.shoot(alex, 'half-made-substitution');
  s.check((await onCourt()).includes(REED) && fiveOnAir(await programValues()).includes('REED'), 'and the game and program still have Reed out there');
  await toggle('Bench').click();
  await s.until('Bench makes five again', floorText, (text) => text === '5 on the floor');
  await s.until('the live game has Bench for Reed', onCourt, (five) => five.includes(BENCH) && !five.includes(REED));
  await s.until('program changes over to Bench', programValues, (values) => fiveOnAir(values).includes('BENCH') && !fiveOnAir(values).includes('REED'));
  s.check((await program())?.id === slot, 'on the same slot, so the slider never left the air');
  await s.shoot(alex, 'substitution-on-air');

  await drexel.getByRole('button', { name: 'Starters' }).click();
  await s.until('Starters puts the first five back', onCourt, (five) => five.includes(REED) && !five.includes(BENCH));

  await apply({ type: 'authority', group: 'stats', source: 'statcrew' });
  await s.until('while StatCrew holds the stats its tag shows', () => drexel.locator('.tag').count(), (count) => count === 1);
  s.check(await toggle('Reed').isDisabled(), 'and the floor is read only');
  await s.shoot(alex, 'statcrew-holds-the-floor', 'section.players');
  await apply({ type: 'authority', group: 'stats', source: 'operator' });
  await s.until('handed back, the floor can be set again', () => toggle('Reed').isEnabled(), Boolean);

  await floor.getByRole('radio', { name: 'DREX' }).click();
  await floor.getByRole('radio', { name: 'REB' }).click();
  const five = tidy(await floor.locator('.quick-value').innerText());
  s.check(five === 'HIPPS 3 REB REED 7 REB TINGLER 2 REB EDOMWONYIN 8 REB DE LAPORTERIE 5 REB', `one team's five over rebounds (${five})`);

  const compared = sliders.getByRole('region', { name: 'The teams compared' });
  const comparison = compared.locator('.comparison');
  await compared.getByRole('button', { name: 'Choose stats' }).click();
  await compared.locator('.stat-chip', { hasText: /^\s*TO/ }).click();
  await compared.locator('.stat-chip', { hasText: 'BENCH' }).click();
  const headings = (await comparison.locator('thead th').allInnerTexts()).map(tidy);
  s.check(headings.join() === 'FIELD GOALS,3-POINTERS,FREE THROWS,REBOUNDS,ASSISTS,BENCH POINTS', `the comparison shows the six picked (${headings.join(', ')})`);
  await s.shoot(alex, 'stats-chosen', 'section.sliders');
  await compared.locator('.quick-row').getByRole('button', { name: 'Preview' }).click();
  await s.until('my preview holds the comparison', async () => (await s.view('alex')).preview.lower?.graphic, (graphic) => graphic === TEAM_STATS);
  await alex.getByRole('button', { name: 'Take' }).click();
  await s.until('Take puts it on program', async () => (await program())?.graphic, (graphic) => graphic === TEAM_STATS);
  await s.until('with Saint Joseph’s ahead on rebounds', programValues, (values) => values?.stat4AwayValue === '17' && values?.stat4AwayLeads === true);
  await apply({ type: 'teamLine', side: 'home', line: { reb: 18 } });
  await s.until('three more Drexel rebounds move the figure and the lead on air', programValues, (values) => values?.stat4HomeValue === '18' && values?.stat4HomeLeads === true && values?.stat4AwayLeads === false);

  for (const [choice, expected] of [['Periods', '1ST HALF,2ND HALF'], ['Leaders', 'POINTS,REBOUNDS,ASSISTS'], ['Game flow', 'LARGEST LEAD,TIME LEADING']] as const) {
    await compared.getByRole('radio', { name: choice }).click();
    const shown = (await comparison.locator('thead th').allInnerTexts()).map(tidy).join();
    s.check(shown === expected && (await compared.locator('.cue-error').count()) === 0, `${choice} compares ${shown}`);
  }
  await s.shoot(alex, 'game-flow', 'section.sliders');

  await players.locator('.roster-player', { hasText: 'Reed' }).click();
  s.check((await players.locator('.line-editor .empty').innerText()) === "Pick a Saint Joseph's player too for a head to head.", 'with one player picked the head to head asks for the other');
  await players.locator('.roster-player', { hasText: 'Carey' }).click();
  await players.locator('.roster-player', { hasText: 'Reed' }).click();
  const duel = players.locator('.quick-row', { hasText: 'Head to head' });
  s.check((await duel.locator('tbody th').allInnerTexts()).join() === 'CAREY,REED', 'Carey, then Reed: the row pits the two against each other');
  await duel.getByRole('button', { name: 'Air' }).click();
  await s.until('Air puts the head to head on program', async () => (await program())?.graphic, (graphic) => graphic === HEAD_TO_HEAD);
  await s.until('and binds both players’ points', programValues, (values) => values?.stat1AwayValue === '16' && values?.stat1HomeValue === '18' && values?.stat1HomeLeads === true);
  await s.shoot(alex, 'head-to-head');

  const slider = players.locator('.quick-row', { hasText: 'Slider' });
  await players.getByRole('radio', { name: 'Bio' }).click();
  await s.until('Reed’s bio has nothing to show', () => slider.innerText(), (text) => text.includes('The roster has no height, weight or hometown for Josh Reed'));
  s.check(await slider.getByRole('button', { name: 'Air' }).isDisabled(), 'and cannot air');
  await alex.getByRole('link', { name: 'Data' }).click();
  await alex.getByRole('option', { name: 'Drexel · MBB', exact: true }).click();
  await alex.locator('.data-table').first().waitFor();
  const row = alex.locator('.data-row', { hasText: 'Josh' });
  const type = async (field: string, text: string) => {
    await row.getByRole('button', { name: new RegExp(`^${field} of .*: empty\\. Edit$`) }).click();
    await alex.locator('.cell-input').fill(text);
    await alex.keyboard.press('Enter');
  };
  await type('Height', '6-40');
  s.check((await alex.locator('.cell-error').innerText()).includes('such as 6-4'), 'the Data page refuses a height it cannot read and says how to write one');
  await alex.locator('.cell-input').fill(`6'4"`);
  await alex.keyboard.press('Enter');
  await alex.locator('.cell-input').waitFor({ state: 'detached' });
  await type('Weight', '200');
  const stored = async () => (await s.world()).entities.player.find((player: { id: string }) => player.id === REED) as { height?: string | null; weight?: number | null };
  await s.until('the World holds his height and weight', stored, (player) => player.height === '6-4' && player.weight === 200);
  await s.shoot(alex, 'height-and-weight');

  await alex.getByRole('link', { name: 'Scorebug' }).click();
  await players.locator('.roster-player', { hasText: 'Reed' }).click();
  await players.getByRole('radio', { name: 'Bio' }).click();
  await s.until('his bio now reads them', async () => tidy(await slider.locator('.quick-value').innerText()), (text) => text.includes(`6'4" HEIGHT`) && text.includes('200 LBS WEIGHT'));
  await slider.getByRole('button', { name: 'Air' }).click();
  await s.until('and airs', async () => (await program())?.graphic, (graphic) => graphic === PLAYER);
  await s.shoot(alex, 'bio');
  await alex.getByRole('button', { name: 'Clear lower' }).click();
  await s.until('Clear lower takes it off', program, (held) => held === undefined);
});
