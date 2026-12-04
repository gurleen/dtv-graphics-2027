/**
 * Binds every entry's demo cue against the seed's Lehigh at Drexel dual, played to the
 * moment the scenes show (see demo.ts), and compares what would go on air with the scene's
 * Default instance. Images are skipped: the scene embeds assets where the data has URLs.
 */

import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadLive, loadSnapshot, migrate, openDb, seed } from '@dtv/db';
import { GameId, GraphicId, indexWorld, OPERATOR, wrestling } from '@dtv/domain';
import { type AnyGraphic, bindValues, EMPTY_SHOW, OperatorId, type ShowContext, showContext, viewShow } from '@dtv/playout';
import { demoDual, SCENES, WRESTLING_V2 } from './index';
import { scorecardValues } from './graphics/dual-scorecard';

const drift = (graphic: string, properties: readonly string[], reason: string) => properties.map((name) => [`wrestling-v2/${graphic} ${name}`, reason] as const);

/** Each disagreement with a scene's Default instance, by `<graphic> <property>`, and why it stands. */
const KNOWN_DRIFT: Readonly<Record<string, string>> = Object.fromEntries([
  ...drift('bout-matchup', ['awayDetail', 'homeDetail'], 'The scene shows a class year beside the school (JUNIOR, SOPHOMORE); the seed’s placeholder wrestlers have none.'),
  ...drift('wrestler-lower-third', ['classYear'], 'The scene shows SOPHOMORE; the seed’s placeholder wrestlers have no class year.'),
  ...drift('bout-pop', ['tag'], 'The scene shows a class year (JUNIOR); the seed’s placeholder wrestlers have none.'),
  ...drift('wrestler-bio', ['detail', 'hometown', 'hometownShown'], 'The scene shows a class year (SOPHOMORE) and a hometown (BETHLEHEM, PA); the seed’s placeholder wrestlers have neither.'),
  ...drift(
    'score-to-break',
    ['awayScore', 'homeScore', 'status', 'awayPrimaryColor', 'awaySecondaryColor'],
    'The scene is basketball’s, with its placeholder game: Campbell at Drexel, 58-61 with 8:42 left. The demo dual is Lehigh at Drexel, 10-6 after 157.',
  ),
  ...drift(
    'probable-lineups',
    [
      ...['title', 'showScore', 'row6OnMat'],
      ...['row2Away', 'row3Home', 'row4Away', 'row5Home'].flatMap((winner) => [`${winner}Points`, `${winner}Won`]),
      ...[2, 3, 4, 5].flatMap((row) => [`row${row}AwayDetail`, `row${row}HomeDetail`]),
    ],
    'The scene’s Default is the live scorecard after 157. The lineup card shows each record and no result, score or bout on the mat.',
  ),
  ...drift(
    'tale-of-the-tape',
    ['awayClassYear', 'homeClassYear'],
    'The scene shows a class year (JR, SO); the seed’s placeholder wrestlers have none.',
  ),
  ...drift(
    'featured-bout',
    ['awayClassYear', 'homeClassYear'],
    'The scene shows a class year (JR, SO); the seed’s placeholder wrestlers have none.',
  ),
  ...drift(
    'featured-bout',
    ['title', 'showSponsor', 'sponsorChip', 'showFooter'],
    'The scene’s Default is Tale of the Tape, with no sponsor, so its foot strip names the dual. Belfor presents Featured Bout, a full-colour logo on the white chip.',
  ),
  ...drift('probable-lineups', ['sponsorChip'], 'The scene’s Default has the Drexel Physical Therapy logo on its chip. Independence Blue Cross presents the lineups with a wordmark for dark glass, which takes no chip.'),
]);

const ENTRIES: readonly AnyGraphic[] = Object.values(WRESTLING_V2);
const DUAL = GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr');
const NOW = Date.parse('2026-12-06T01:30:00Z');

async function seededContext(): Promise<ShowContext> {
  const db = openDb(':memory:');
  migrate(db, { backupDir: '/dev/null' });
  await seed(db, { dir: join(import.meta.dir, '../../data/seed') });
  const world = indexWorld(loadSnapshot(db));
  const lives = loadLive(db);
  db.sqlite.close();
  return showContext({ world, gameId: DUAL, live: (game) => lives.get(game), now: NOW });
}

const seeded = await seededContext();
const seededLive = seeded.live?.sport === 'wrestling' ? seeded.live : undefined;
if (!seededLive) throw new Error('The seed has no live state for the dual');
const moments = demoDual(seededLive, NOW);
const at = (live: wrestling.WrestlingLive, now = NOW): ShowContext => ({ ...seeded, live, now });
/** The scorebug's Default is a bout in progress; every other scene's is the break after 157. */
const momentOf = (entry: AnyGraphic) => at(entry.id === 'wrestling-v2/bout-scorebug' ? moments.bout : moments.between);

const bound = (entry: AnyGraphic, params: unknown, context: ShowContext) =>
  bindValues(entry, { graphic: GraphicId.parse(entry.id), params: entry.params.parse(params), step: 0, overrides: {} }, context) as Record<string, unknown>;

describe('every entry binds its demo to the scene’s Default instance', () => {
  for (const entry of ENTRIES) {
    test(entry.id, () => {
      const values = bound(entry, entry.demo, momentOf(entry));
      const found: Record<string, { bound: unknown; scene: unknown }> = {};
      for (const [name, value] of Object.entries(values)) {
        const scene = entry.scene.defaults[name];
        if (String(scene).startsWith('asset:')) continue;
        if (value !== scene) found[`${entry.id} ${name}`] = { bound: value, scene };
      }
      const known = Object.keys(KNOWN_DRIFT).filter((key) => key.startsWith(`${entry.id} `));
      expect(Object.keys(found).filter((key) => !(key in KNOWN_DRIFT)).map((key) => ({ key, ...found[key] }))).toEqual([]);
      expect(known.filter((key) => !(key in found)), 'KNOWN_DRIFT entries that now agree; delete them').toEqual([]);
    });
  }
});

test('every scene has a registry entry', () => {
  const played = new Set(ENTRIES.map((entry) => entry.scene.file));
  expect(Object.values(SCENES).map((scene) => scene.file).filter((file) => !played.has(file))).toEqual([]);
});

test('the free panel holds the bout scorebug at 1 and Score to Break at 2, and every entry labels its demo', () => {
  const view = viewShow({ registry: WRESTLING_V2, state: EMPTY_SHOW, operator: OperatorId.parse('golden'), operators: [], revision: seeded.world.revision, context: at(moments.between) });
  expect(view.free.map((cue) => [cue.graphic, cue.error])).toEqual([
    ['wrestling-v2/bout-scorebug', null],
    ['wrestling-v2/score-to-break', null],
  ]);
  expect(ENTRIES.map((entry) => entry.label(entry.params.parse(entry.demo), { ...at(moments.between), sponsor: undefined }))).toEqual([
    'Bout scorebug',
    'Score to break · left',
    'Bout matchup · 157',
    'Devin Brooks · 157 · season',
    'Bio · Devin Brooks',
    'Pop · Wrestler · LEH',
    'Bout result · 157',
    'Probable lineups',
    'Dual scorecard',
    'Tale of the tape · 157',
    'Featured bout · 157',
  ]);
});

describe('the bout scorebug', () => {
  const bug = WRESTLING_V2['wrestling-v2/bout-scorebug'];
  const values = (live: wrestling.WrestlingLive, now = NOW) => bound(bug, {}, at(live, now));
  const apply = (live: wrestling.WrestlingLive, commands: wrestling.WrestlingCommand[], now = NOW) =>
    commands.reduce((state, command) => {
      const applied = wrestling.applyWrestling(state, command, { source: OPERATOR, now });
      if (!applied.ok) throw new Error(`refused ${command.type}`);
      return applied.live;
    }, live);
  const pick = (all: Record<string, unknown>, names: readonly string[]) => Object.fromEntries(names.map((name) => [name, all[name]]));

  test('before the first bout shows the start weight up next', () => {
    expect(pick(values(seededLive), ['label', 'centerText', 'awayName', 'homeName', 'awayScore', 'homeScore', 'ridingTime'])).toEqual({
      label: 'UP NEXT',
      centerText: '133 LBS',
      awayName: 'BRANDT',
      homeName: 'WHITLOCK',
      awayScore: '',
      homeScore: '',
      ridingTime: '',
    });
  });

  test('a called takedown shows with its points while the score holds back until then', () => {
    const scored = apply(moments.bout, [{ type: 'score', side: 'home', value: 8 }]);
    expect(pick(values(scored), ['homeScore', 'homeCall'])).toEqual({ homeScore: '5', homeCall: '' });
    const called = apply(scored, [{ type: 'release', side: 'home', at: NOW, call: 'takedown' }], NOW + 1000);
    expect(pick(values(called, NOW + 1000), ['homeScore', 'homeCall', 'awayCall'])).toEqual({ homeScore: '8', homeCall: 'TAKEDOWN +3', awayCall: '' });
    expect(values(called, NOW + 1000 + wrestling.AIRED_DISPLAY_MS.call).homeCall).toBe('');
  });

  test('a final bout shows its result in place of the clock and dims the loser', () => {
    const final = apply(moments.bout, [{ type: 'result', weight: '157', result: { type: 'fall', winner: 'away', atMs: 200_000 } }]);
    expect(pick(values(final), ['weightClass', 'label', 'centerText', 'awayDimmed', 'homeDimmed', 'awayDualScore', 'homeRiding', 'ridingTime'])).toEqual({
      weightClass: '157',
      label: 'FINAL',
      centerText: 'FALL 3:20',
      awayDimmed: false,
      homeDimmed: true,
      awayDualScore: 16,
      homeRiding: false,
      ridingTime: '',
    });
  });

  test('a minute of riding advantage earns the point; the bands follow the red side', () => {
    const ridden = apply(moments.bout, [{ type: 'riding', ms: { away: 0, home: 61_000 } }, { type: 'redSide', side: 'home' }]);
    expect(pick(values(ridden), ['ridingTime', 'ridingPoint', 'awayBandColor', 'homeBandColor'])).toEqual({
      ridingTime: '1:01',
      ridingPoint: true,
      awayBandColor: wrestling.BAND_COLORS.green,
      homeBandColor: wrestling.BAND_COLORS.red,
    });
  });
});

test('the bout result cannot air without a confirmed result', () => {
  const result = WRESTLING_V2['wrestling-v2/bout-result'];
  expect(() => bound(result, { weight: 'current' }, at(moments.between))).toThrow('The 165 bout has no confirmed result');
  expect(bound(result, { weight: '149' }, at(moments.between))).toMatchObject({ lastName: 'PRUITT', resultType: 'FALL', resultDetail: '4:12', teamPoints: '+6', awayDualScore: '10', homeDualScore: '3' });
});

test('the bout matchup needs both wrestlers and shows the dual score before the bout', () => {
  const matchup = WRESTLING_V2['wrestling-v2/bout-matchup'];
  expect(bound(matchup, {}, at(moments.between))).toMatchObject({ weightClass: '165', awayLastName: 'VOSS', awayRank: '', awayDualScore: '10', homeDualScore: '6' });
  const gap = { ...moments.between, bouts: { ...moments.between.bouts, '165': { ...moments.between.bouts['165'], home: null } } };
  expect(() => bound(matchup, {}, at(gap))).toThrow('The lineup has no Drexel wrestler at 165');
});

test('the lineup card shows records alone, and the scorecard follows the dual from live to final', () => {
  const rows = (values: Record<string, unknown>, field: string) => Array.from({ length: 10 }, (_, index) => values[`row${index + 1}${field}`]);
  const lineup = bound(WRESTLING_V2['wrestling-v2/probable-lineups'], {}, at(moments.between));
  expect([lineup.title, lineup.showScore, rows(lineup, 'Start'), rows(lineup, 'OnMat').some(Boolean), rows(lineup, 'AwayWon').some(Boolean), lineup.row2AwayDetail]).toEqual([
    'PROBABLE LINEUPS',
    false,
    [false, true, false, false, false, false, false, false, false, false],
    false,
    false,
    '14-2',
  ]);
  const card = WRESTLING_V2['wrestling-v2/dual-scorecard'];
  const before = bound(card, {}, at(seededLive));
  expect([before.title, before.showScore, before.awayScore]).toEqual(['DUAL SCORECARD', true, '0']);
  const final = bound(card, {}, at({ ...moments.between, phase: 'final' }));
  expect([final.title, final.showScore, rows(final, 'OnMat').some(Boolean), final.awayScore]).toEqual(['FINAL', true, false, '10']);
});

test('a sponsor’s wordmark for dark glass goes on the strip, a full-colour logo on the chip, and no sponsor shows nothing', () => {
  const strip = (values: Record<string, unknown>) => [values.sponsorLogo, values.showSponsor, values.sponsorChip];
  const context = at(moments.between);
  expect(strip(bound(WRESTLING_V2['wrestling-v2/probable-lineups'], {}, context))).toEqual(['/assets/images/sponsors/independence_blue_cross.png', true, false]);
  expect(strip(bound(WRESTLING_V2['wrestling-v2/dual-scorecard'], {}, context))).toEqual(['/assets/images/sponsors/drexel_physical_therapy_trimmed.png', true, true]);
  expect(strip(scorecardValues('live', { ...context, sponsor: undefined }))).toEqual([null, false, false]);
});

test('a nationally ranked team carries its rank wherever a graphic names it', () => {
  const lehigh = seeded.game!.sides.away.team.id;
  const { snapshot } = seeded.world;
  const teamSeason = snapshot.entities.teamSeason.map((each) => (each.teamId === lehigh ? { ...each, nationalRank: 4 } : each));
  const world = indexWorld({ ...snapshot, entities: { ...snapshot.entities, teamSeason } });
  const homeWon = { ...moments.between.bouts['149'], result: { ...moments.between.bouts['149'].result!, winner: 'home' as const } };
  const live = { ...moments.between, bouts: { ...moments.between.bouts, '149': homeWon } };
  const ranked = (state: wrestling.WrestlingLive) => showContext({ world, gameId: DUAL, live: () => state, now: NOW });
  const card = bound(WRESTLING_V2['wrestling-v2/dual-scorecard'], {}, ranked(live));
  const result = bound(WRESTLING_V2['wrestling-v2/bout-result'], { weight: '149' }, ranked(live));
  expect([
    card.awaySchool,
    card.homeSchool,
    bound(WRESTLING_V2['wrestling-v2/bout-matchup'], {}, ranked(live)).awayDetail,
    bound(WRESTLING_V2['wrestling-v2/bout-scorebug'], {}, ranked(moments.bout)).awayAcronym,
    result.loserSchool,
    result.awayAcronym,
  ]).toEqual(['#4 LEHIGH', 'DREXEL', '#4 LEHIGH', '#4 LEH', '#4 LEHIGH', '#4 LEH']);
});
