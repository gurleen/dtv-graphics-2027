/**
 * Binds every entry's demo cue against the seed data (Saint Joseph's at Drexel) and compares
 * what would go on air with the scene's Default instance. One check proves the bind, the
 * seed and the scene the designer previews in Rive agree. Images are skipped: the scene
 * embeds assets where the data has URLs.
 */

import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadLive, loadSnapshot, migrate, openDb, seed } from '@dtv/db';
import { basketball, Color, Game, GameId, GraphicId, indexWorld, PlayerId, Url } from '@dtv/domain';
import { type AnyGraphic, bindValues, EMPTY_SHOW, OperatorId, showContext, viewShow } from '@dtv/playout';
import { figureColors, scoreColor, WHITE } from './graphics/shared';
import { BASKETBALL_V2, DEMO_OUT_OF_TOWN, SCENES } from './index';

/** One reason for several properties of one graphic. */
const drift = (graphic: string, properties: readonly string[], reason: string) => properties.map((name) => [`basketball-v2/${graphic} ${name}`, reason] as const);

/** Each disagreement with a scene's Default instance, by `<graphic> <property>`, and why it stands. */
const KNOWN_DRIFT: Readonly<Record<string, string>> = Object.fromEntries([
  ...drift(
    'scorebug',
    ['period'],
    'The scene says 2ND PERIOD; periodLabel says 2ND HALF for men’s games, as Score to Break does. Open question in docs/ARCHITECTURE.md section 7.',
  ),
  ...['starting-five', 'halftime-adjustments'].flatMap((graphic) =>
    drift(graphic, ['awaySecondaryColor'], 'This scene says #a7a9ac for Saint Joseph’s; the seed says #101010, as three other scenes do. Open question in docs/ARCHITECTURE.md section 7.'),
  ),
  ...drift('halftime-statistics', ['awayScore', 'homeScore'], 'The scene shows a halftime score (31-34); the demo game is in the 2nd half at 68-72.'),
  ...drift('player-to-watch', ['bodyText'], 'Placeholder copy; the bind blanks it in stats mode.'),
  ...drift(
    'player-of-the-game',
    ['contextLabel', 'stat1Value', 'stat2Value', 'stat3Value', 'stat4Value', 'bodyText'],
    'The scene’s placeholder is a finished game against St. John’s (24 PTS, 8 REB, 5 AST, 9-14 FG) with copy for text mode; the demo game is Saint Joseph’s at Drexel, mid-game.',
  ),
  ...drift('conference-standings', ['awayTeam'], 'The scene’s away team is the CAA placeholder Campbell; the demo game’s visitor, Saint Joseph’s, is outside the conference, so no row is tinted for it.'),
  ...drift(
    'score-to-break',
    ['awayScore', 'homeScore', 'status', 'awayPrimaryColor', 'awaySecondaryColor'],
    'The scene’s placeholder game is Campbell at Drexel, 58-61 with 8:42 left; the demo game is Saint Joseph’s at Drexel, 68-72 with 13:59 left.',
  ),
  ...drift('press-conference', ['nextGameLabel', 'nextGameOpponent', 'nextGameDate'], 'The scene shows a sample next game so the design previews full; the seed holds only the demo game, so the bind blanks all three.'),
  ...drift('team-lower-third', ['stat1Value', 'stat2Value'], 'The scene’s placeholder record (14-3, 8-1) is not the 14-6, 6-3 the matchup scenes and the seed agree on.'),
  ...drift('team-lower-third', ['bodyText'], 'Placeholder copy; the bind blanks it in stats mode.'),
]);

const ENTRIES: readonly AnyGraphic[] = Object.values(BASKETBALL_V2);

async function seededContext() {
  const db = openDb(':memory:');
  migrate(db, { backupDir: '/dev/null' });
  await seed(db, { dir: join(import.meta.dir, '../../data/seed') });
  const world = indexWorld(loadSnapshot(db));
  const lives = loadLive(db);
  db.sqlite.close();
  return showContext({ world, gameId: GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb'), live: (game) => lives.get(game), now: Date.parse('2026-11-08T21:00:00Z'), outOfTown: DEMO_OUT_OF_TOWN });
}

describe('every entry binds its demo to the scene’s Default instance', async () => {
  const context = await seededContext();
  for (const entry of ENTRIES) {
    test(entry.id, () => {
      const values = bindValues(entry, { graphic: GraphicId.parse(entry.id), params: entry.params.parse(entry.demo), step: 0, overrides: {} }, context);
      const drift: Record<string, { bound: unknown; scene: unknown }> = {};
      for (const [name, value] of Object.entries(values)) {
        const scene = entry.scene.defaults[name];
        if (String(scene).startsWith('asset:')) continue;
        if (value !== scene) drift[`${entry.id} ${name}`] = { bound: value, scene };
      }
      const known = Object.keys(KNOWN_DRIFT).filter((key) => key.startsWith(`${entry.id} `));
      expect(Object.keys(drift).filter((key) => !(key in KNOWN_DRIFT)).map((key) => ({ key, ...drift[key] }))).toEqual([]);
      expect(known.filter((key) => !(key in drift)), 'KNOWN_DRIFT entries that now agree; delete them').toEqual([]);
    });
  }
});

test('every scene has a registry entry', () => {
  const played = new Set(ENTRIES.map((entry) => entry.scene.file));
  expect(Object.values(SCENES).map((scene) => scene.file).filter((file) => !played.has(file))).toEqual([]);
});

describe('what the entries do beyond their values', async () => {
  const context = await seededContext();
  const bound = (entry: AnyGraphic, params: unknown, step: number, at = context) =>
    bindValues(entry, { graphic: GraphicId.parse(entry.id), params: entry.params.parse(params), step, overrides: {} }, at);
  const REED = PlayerId.parse('drexel-mbb@2026-27/reed-josh');

  test('every entry labels its demo cue', () => {
    for (const entry of ENTRIES) expect(entry.label(entry.params.parse(entry.demo), { ...context, sponsor: undefined }), entry.id).toMatch(/\S/);
    expect(ENTRIES.map((entry) => entry.label(entry.params.parse(entry.demo), { ...context, sponsor: undefined }))).toContain('Talent · Rob Brooks + Mike Tuberosa');
  });

  test('the free panel holds the scorebug at 1 and Score to Break at 2, nothing else', () => {
    expect(ENTRIES.filter((entry) => entry.free).map((entry) => entry.id)).toEqual(['basketball-v2/scorebug', 'basketball-v2/score-to-break']);
  });

  test('a leading figure takes the secondary colour, or white where that would not read on the row', () => {
    const score = (primary: string, secondary: string) => scoreColor({ primaryColor: Color.parse(primary), secondaryColor: Color.parse(secondary) }) as string;
    expect(score('#07294d', '#ffc600')).toBe('#ffc600');
    expect(score('#c2071b', '#101010')).toBe('#ffffff');
    expect(score('#1d2f68', '#00665e')).toBe('#ffffff');
  });

  test('only the leading figure of a comparison takes the secondary colour', () => {
    const [drexel, brown] = [
      { primaryColor: Color.parse('#07294d'), secondaryColor: Color.parse('#ffc600') },
      { primaryColor: Color.parse('#4e3629'), secondaryColor: Color.parse('#ffffff') },
    ];
    expect(figureColors({ awayLeads: false, homeLeads: true }, brown, drexel)).toEqual({ awayColor: WHITE, homeColor: drexel.secondaryColor });
    expect(figureColors({ awayLeads: true, homeLeads: false }, brown, drexel)).toEqual({ awayColor: brown.secondaryColor, homeColor: WHITE });
  });

  test('a talent lower third shows the role the crew has tonight', () => {
    const crew = context.crew.map((member, index) => (index === 0 ? { ...member, role: 'Host' } : member));
    const values = bound(BASKETBALL_V2['basketball-v2/talent-lower-third-single'], { talents: ['rob-brooks'] }, 0, { ...context, crew });
    expect(values.talent1Role).toBe('HOST');
  });

  const demoLive = context.live?.sport === 'basketball' ? context.live : undefined;
  if (!demoLive) throw new Error('The demo game has no live state');
  const during = (changes: Partial<basketball.BasketballLive>) => ({ ...context, live: { ...demoLive, ...changes } });
  const player = (id: string) => PlayerId.parse(id);
  /** What a slider's columns say, headline over detail, without the empty ones. */
  const columnsOf = (values: Record<string, unknown>) => [1, 2, 3].filter((n) => values[`column${n}Shows`]).map((n) => [values[`column${n}Headline`], values[`column${n}Detail`]]);

  test('the scorebug slider gives each commentator a column, takes custom text, and needs a venue', () => {
    const slider = BASKETBALL_V2['basketball-v2/scorebug-slider'];
    const said = (params: unknown, at = context) => columnsOf(bound(slider, params, 0, at));
    expect(said({ kind: 'commentators', talents: ['rob-brooks'] })).toEqual([['ROB BROOKS', 'PLAY-BY-PLAY']]);
    expect(said({ kind: 'commentators', talents: ['rob-brooks', 'mike-tuberosa', 'tessa-peloso'] })).toEqual([
      ['ROB BROOKS', 'PLAY-BY-PLAY'],
      ['MIKE TUBEROSA', 'COLOR ANALYST'],
      ['TESSA PELOSO', 'SIDELINE REPORTER'],
    ]);
    expect(said({ kind: 'reporting', talent: 'tessa-peloso' })).toEqual([['TESSA PELOSO', 'REPORTING']]);
    expect(() => said({ kind: 'reporting', talent: 'nobody' })).toThrow('Talent nobody is gone');
    const fed = during({ officials: ['Ed Corliss', 'Steven Perry Jr', 'Tim Kelly'] });
    expect(() => said({ kind: 'officials' })).toThrow('The officials are not known yet');
    expect(said({ kind: 'officials' }, fed)).toEqual([['ED CORLISS', 'OFFICIAL'], ['STEVEN PERRY JR', 'OFFICIAL'], ['TIM KELLY', 'OFFICIAL']]);
    expect(said({ kind: 'officials' }, { ...fed, show: { ...fed.show!, officials: ['Edward Corliss'] } })).toEqual([['EDWARD CORLISS', 'OFFICIAL']]);
    expect(said({ kind: 'custom', title: 'Attendance', subtitle: '4,212' })).toEqual([['ATTENDANCE', '4,212']]);
    expect(() => said({ kind: 'venue' }, { ...context, game: { ...context.game!, venue: undefined } })).toThrow('The game has no venue');
    expect(slider.label(slider.params.parse({ kind: 'commentators', talents: ['rob-brooks', 'mike-tuberosa'] }), { ...context, sponsor: undefined })).toBe('Slider · Rob Brooks and Mike Tuberosa');
  });

  test('the scorebug slider reads a team’s insights off the play by play', () => {
    const slider = BASKETBALL_V2['basketball-v2/scorebug-slider'];
    // The demo game is at 13:59 of the 2nd half: Drexel on a 10-0 run from 16:30, Saint Joseph's missing five straight.
    const shot = (side: 'away' | 'home', seconds: number, value: 1 | 2 | 3, made: boolean) => ({ period: 2, remainingMs: seconds * 1000, side, value, made });
    const shots = [
      shot('away', 1050, 2, true),
      shot('home', 990, 3, true),
      ...[980, 940, 900, 880, 860].map((seconds) => shot('away', seconds, 2, false)),
      shot('home', 970, 2, true),
      shot('home', 930, 3, true),
      shot('home', 870, 2, true),
    ];
    const at = during({ shots });
    const said = (params: unknown) => columnsOf(bound(slider, params, 0, at));
    expect(said({ kind: 'insights', side: 'home' })).toEqual([['10-0 RUN', 'OVER 2:31']]);
    expect(said({ kind: 'insights', side: 'away' })).toEqual([['3:31', 'SCORING DROUGHT'], ['0 OF LAST 5', 'FIELD GOALS']]);
    expect(said({ kind: 'insights', side: 'away', insights: ['fgStreak'] })).toEqual([['0 OF LAST 5', 'FIELD GOALS']]);
    expect(() => said({ kind: 'insights', side: 'home', insights: ['scoringDrought'] })).toThrow('Nothing stands out about Drexel right now');
    expect(() => bound(slider, { kind: 'insights', side: 'home' }, 0, during({ shots: [] }))).toThrow('The game has no play by play yet');
    expect(slider.label(slider.params.parse({ kind: 'insights', side: 'home' }), { ...at, sponsor: undefined })).toBe('Slider · Drexel insights');

    // Cued, it keeps what held and the shots there were; on air the clock runs, then Drexel scores.
    const pinned = slider.pin!(slider.params.parse({ kind: 'insights', side: 'away' }), at);
    expect(pinned).toEqual({ kind: 'insights', side: 'away', insights: ['scoringDrought', 'fgStreak'], asOf: shots.length });
    const clock = { running: true as const, remainingMs: 839_000, since: at.now };
    const onAir = (seconds: number, more: typeof shots = []) => columnsOf(bound(slider, pinned, 0, { ...during({ clock, shots: [...shots, ...more] }), now: at.now + seconds * 1000 }));
    expect(onAir(9)).toEqual([['3:40', 'SCORING DROUGHT'], ['0 OF LAST 5', 'FIELD GOALS']]);
    expect(onAir(9, [shot('home', 832, 2, true), shot('away', 832, 2, false)])).toEqual([['3:40', 'SCORING DROUGHT'], ['0 OF LAST 5', 'FIELD GOALS']]);
    expect(onAir(30, [shot('away', 829, 3, true)])).toEqual([['3:41', 'SCORING DROUGHT'], ['0 OF LAST 5', 'FIELD GOALS']]);
  });

  test('the scorebug slider wears one team’s colours when the line is about that team, and both teams’ otherwise', () => {
    const slider = BASKETBALL_V2['basketball-v2/scorebug-slider'];
    const rows = (params: unknown) => {
      const values = bound(slider, params, 0);
      return [values.showsLogo, values.upperPrimaryColor, values.lowerPrimaryColor];
    };
    const [away, home] = [context.game!.sides.away.brand.primaryColor, context.game!.sides.home.brand.primaryColor];
    expect(rows({ kind: 'venue' })).toEqual([false, away, home]);
    expect(rows({ kind: 'insights', side: 'home' })).toEqual([true, home, home]);
    expect(rows({ kind: 'fouls', side: 'away' })).toEqual([true, away, away]);
  });

  test('the scorebug slider lists a team’s players in foul trouble, the most fouls first', () => {
    const slider = BASKETBALL_V2['basketball-v2/scorebug-slider'];
    const said = (at = context) => columnsOf(bound(slider, { kind: 'fouls', side: 'home' }, 0, at));
    expect(said()).toEqual([['EDOMWONYIN', '4 FOULS'], ['TINGLER', '3 FOULS'], ['DE LAPORTERIE', '2 FOULS']]);
    expect(() => said(during({ players: { [REED]: basketball.StatLine.parse({ pf: 1 }) } }))).toThrow('Nobody on Drexel has 2 fouls yet');
  });

  test('the scorebug slider names the next home game and its day, and never a time', () => {
    const slider = BASKETBALL_V2['basketball-v2/scorebug-slider'];
    const game = (id: string, startsAt: string, away: string, home: string) =>
      Game.parse({ id: `2026-27/${id}`, seasonId: '2026-27', program: 'mbb', awayTeamId: away, homeTeamId: home, startsAt });
    const later = [
      game('2026-12-02/drexel-mbb.at.saint-josephs-mbb', '2026-12-02T19:00:00-05:00', 'drexel-mbb', 'saint-josephs-mbb'),
      game('2026-12-19/saint-josephs-mbb.at.drexel-mbb', '2026-12-19T19:00:00-05:00', 'saint-josephs-mbb', 'drexel-mbb'),
    ];
    const world = indexWorld({ ...context.world.snapshot, entities: { ...context.world.snapshot.entities, game: [...context.world.snapshot.entities.game, ...later] } });
    expect(columnsOf(bound(slider, { kind: 'nextHomeGame' }, 0, { ...context, world }))).toEqual([["VS SAINT JOSEPH'S", 'NEXT HOME GAME  ·  SATURDAY, DECEMBER 19']]);
    expect(() => bound(slider, { kind: 'nextHomeGame' }, 0)).toThrow('The data has no later home game for Drexel');
  });

  test('the team stats slider compares any stat the feeds count and floods the team ahead', () => {
    const entry = BASKETBALL_V2['basketball-v2/scorebug-team-stats'];
    const stat = (params: unknown, n: number, at = context) => {
      const values = bound(entry, params, 0, at);
      return ['Label', 'AwayValue', 'AwayDetail', 'HomeValue', 'HomeDetail', 'AwayLeads', 'HomeLeads'].map((field) => values[`stat${n}${field}`]);
    };
    expect(stat({ kind: 'stats' }, 1)).toEqual(['FIELD GOALS', '12-28', '43%', '13-27', '48%', false, true]);
    // Turnovers: the fewer the better.
    expect(stat({ kind: 'stats', stats: ['to'] }, 1)).toEqual(['TURNOVERS', '5', '', '7', '', true, false]);
    expect(stat({ kind: 'stats', stats: ['paint', 'bench'] }, 2)).toEqual(['BENCH POINTS', '12', '', '9', '', true, false]);
    expect(bound(entry, { kind: 'stats', stats: ['to'] }, 0).slabWidth).toBeLessThan(bound(entry, { kind: 'stats' }, 0).slabWidth as number);
    expect(() => bound(entry, { kind: 'stats', stats: ['bench'] }, 0, during({ pointsFrom: { away: null, home: null } }))).toThrow('No feed has counted bench points yet');
    const none = basketball.StatLine.parse({});
    expect(() => bound(entry, { kind: 'stats' }, 0, during({ team: { away: none, home: none } }))).toThrow('The game has no team stats yet');
  });

  test('the team stats slider shows the scoring by period and each team’s leaders', () => {
    const entry = BASKETBALL_V2['basketball-v2/scorebug-team-stats'];
    const periods = bound(entry, { kind: 'periods' }, 0);
    expect([1, 2].map((n) => [periods[`stat${n}Label`], periods[`stat${n}AwayValue`], periods[`stat${n}HomeValue`]])).toEqual([['1ST HALF', '59', '56'], ['2ND HALF', '9', '16']]);
    expect([periods.stat3Label, periods.stat3AwayLeads]).toEqual(['', false]);
    const leaders = bound(entry, { kind: 'leaders' }, 0);
    expect([1, 2, 3].map((n) => [leaders[`stat${n}Label`], leaders[`stat${n}AwayDetail`], leaders[`stat${n}AwayValue`], leaders[`stat${n}HomeDetail`], leaders[`stat${n}HomeValue`]])).toEqual([
      ['POINTS', 'CAREY', '16', 'REED', '18'],
      ['REBOUNDS', 'MARRS', '6', 'EDOMWONYIN', '8'],
      ['ASSISTS', 'JOHNSON', '4', 'HIPPS', '5'],
    ]);
    expect(() => bound(entry, { kind: 'leaders' }, 0, during({ players: {} }))).toThrow('The game has no box score yet');
    expect(() => bound(entry, { kind: 'periods' }, 0, during({ shots: [] }))).toThrow('The game has no play by play yet');
  });

  test('the player slider lists what the roster holds, tonight’s line or the season', () => {
    const entry = BASKETBALL_V2['basketball-v2/scorebug-player'];
    const withBio = context.world.snapshot.entities.player.map((row) => (row.id === REED ? { ...row, height: '6-4', weight: 200, hometown: 'Sample City, Pa.' } : { ...row, hometown: null }));
    const world = indexWorld({ ...context.world.snapshot, entities: { ...context.world.snapshot.entities, player: withBio } });
    const facts = (params: unknown, at = context) => {
      const values = bound(entry, params, 0, at);
      return [1, 2, 3, 4].filter((n) => values[`fact${n}Shows`]).map((n) => [values[`fact${n}Value`], values[`fact${n}Label`]]);
    };
    expect(facts({ player: REED }, { ...context, world })).toEqual([[`6'4"`, 'HEIGHT'], ['200 LBS', 'WEIGHT'], ['SAMPLE CITY, PA.', 'HOMETOWN']]);
    expect(() => facts({ player: 'drexel-mbb@2026-27/hipps' }, { ...context, world })).toThrow(/The roster has no height, weight or hometown for .*Hipps/);
    expect(facts({ player: REED, line: { kind: 'game', stats: ['pts', 'fg'] } })).toEqual([['18', 'PTS'], ['6-11', 'FG']]);
    // A player the box score has no line for has done nothing yet; with no box score nobody's line is known.
    const onlyReed = during({ players: { [REED]: demoLive.players[REED]! } });
    expect(facts({ player: 'drexel-mbb@2026-27/hipps', line: { kind: 'game', stats: ['pts'] } }, onlyReed)).toEqual([['0', 'PTS']]);
    expect(() => facts({ player: REED, line: { kind: 'game' } }, during({ players: {} }))).toThrow('The game has no box score yet');
  });

  test('the sliders for the five on the floor follow a substitution and say when nobody is set', () => {
    const five = BASKETBALL_V2['basketball-v2/scorebug-team-five'];
    const ten = BASKETBALL_V2['basketball-v2/scorebug-on-floor'];
    const roster = context.world.snapshot.entities.player;
    const sub = { ...roster.find((row) => row.id === REED)!, id: player('drexel-mbb@2026-27/sample'), lastName: 'Sample', jersey: '44' };
    const world = indexWorld({ ...context.world.snapshot, entities: { ...context.world.snapshot.entities, player: [...roster, sub] } });
    const subbed = { ...during({ onCourt: { ...demoLive.onCourt, home: [...demoLive.onCourt.home.filter((id) => id !== REED), sub.id] } }), world };
    const names = (entry: AnyGraphic, params: unknown, prefix: string, at = context) => {
      const values = bound(entry, params, 0, at);
      return [1, 2, 3, 4, 5].map((n) => values[`${prefix}${n}Name`]);
    };
    expect(names(five, { side: 'home' }, 'player')).toContain('REED');
    for (const [entry, params, prefix] of [[five, { side: 'home' }, 'player'], [ten, {}, 'homePlayer']] as const) {
      const after = names(entry, params, prefix, subbed);
      expect(after).toContain('SAMPLE');
      expect(after).not.toContain('REED');
    }
    const unset = during({ onCourt: { away: demoLive.onCourt.away, home: [] } });
    expect(() => names(five, { side: 'home' }, 'player', unset)).toThrow("Drexel's five on the floor are not set");
    expect(() => names(ten, {}, 'homePlayer', unset)).toThrow("Drexel's five on the floor are not set");
    // Without a box score a cell shows the position, not a false nought.
    expect(bound(ten, {}, 0, during({ players: {} })).homePlayer1Line).toBe('GUARD');
    expect(bound(five, { side: 'home' }, 0, during({ players: {} })).player1Figure).toBe('');
    expect(bound(five, { side: 'home', stat: 'reb' }, 0).figureLabel).toBe('REB');
  });

  test('the starting five slider shows both teams in the order asked, each with a season average or the position', () => {
    const entry = BASKETBALL_V2['basketball-v2/scorebug-starting-five'];
    const cells = (params: unknown, team: 'first' | 'second', at = context) => {
      const values = bound(entry, params, 0, at);
      return [1, 2, 3, 4, 5].map((n) => [values[`${team}Player${n}Name`], values[`${team}Player${n}Figure`], values[`${team}Player${n}Label`]]);
    };
    // The visitors come first unless asked otherwise.
    expect(cells({}, 'first')[0]![0]).toBe('CAREY');
    expect(cells({}, 'second')[0]![0]).toBe('REED');
    expect(cells({ first: 'home' }, 'first')[0]![0]).toBe('REED');
    expect(cells({ first: 'home' }, 'second')[0]![0]).toBe('CAREY');
    expect(bound(entry, { first: 'home' }, 0).firstLogo).toBe(bound(entry, {}, 0).secondLogo);
    // The seed has a season line for Reed alone; the others show nothing rather than a false nought.
    expect(cells({ first: 'home' }, 'first').slice(0, 2)).toEqual([['REED', '18.4', 'PPG'], ['HIPPS', '', '']]);
    expect(cells({ figure: 'position' }, 'second')[0]).toEqual(['REED', 'G', 'GUARD']);
    // A jersey takes its slot, on its own team's roster.
    const hipps = cells({}, 'second')[1]!;
    expect(cells({ numbers: { away: ['', '', '', '', ''], home: ['', '', '', '', '0'] } }, 'second')[4]).toEqual(hipps);
    expect(() => cells({ numbers: { away: ['', '', '', '', ''], home: ['99', '', '', '', ''] } }, 'second')).toThrow('has no #99 on its 2026-27 roster');
    expect(() => cells({}, 'second', during({ starters: { away: demoLive.starters.away, home: [] } }))).toThrow("Drexel's starters are not set");
    // Two steps: the first team, then the other.
    expect([0, 1].map((step) => bound(entry, {}, step).step)).toEqual([0, 1]);
  });

  test('the full-width starting five shows what the slider shows, and takes the scorebug off air', () => {
    const [slider, full] = [BASKETBALL_V2['basketball-v2/scorebug-starting-five'], BASKETBALL_V2['basketball-v2/starting-five-full-width']];
    for (const params of [{}, { first: 'home', figure: 'position' }]) for (const step of [0, 1]) expect(bound(full, params, step)).toEqual(bound(slider, params, step));
    expect(full.clears).toEqual(['bug']);
  });

  test('every starting five carries the sponsor the Starting Five has', () => {
    const graphics = ['basketball-v2/starting-five', 'basketball-v2/scorebug-starting-five', 'basketball-v2/starting-five-full-width'] as const;
    for (const graphic of graphics) expect(bound(BASKETBALL_V2[graphic], {}, 0).sponsorLogo).toBe('/assets/images/sponsors/independence_blue_cross.png');
  });

  test('the head to head floods the better figure and neither when they are level', () => {
    const entry = BASKETBALL_V2['basketball-v2/scorebug-head-to-head'];
    const [carey, reed] = [player('saint-josephs-mbb@2026-27/carey'), REED];
    const line = (pts: number, reb: number) => basketball.StatLine.parse({ pts, reb });
    const values = bound(entry, { away: carey, home: reed }, 0, during({ players: { [carey]: line(20, 5), [reed]: line(18, 5) } }));
    expect([1, 2].map((n) => [values[`stat${n}AwayLeads`], values[`stat${n}HomeLeads`]])).toEqual([[true, false], [false, false]]);
    expect(entry.params.safeParse({ away: carey, home: reed, line: { kind: 'game', stats: ['pts'] } }).success).toBe(false);
  });

  test('the game flow scales its chart to the largest lead and marks each later period', () => {
    const entry = BASKETBALL_V2['basketball-v2/scorebug-game-flow'];
    const values = bound(entry, {}, 0);
    const leads = Array.from({ length: 61 }, (_, index) => values[`flow${index + 1}Lead`] as number);
    expect(Math.max(...leads.map(Math.abs))).toBeLessThanOrEqual(1);
    // The home team's lead hangs below the line: Drexel is up 4, and the largest lead of the night was 12.
    expect(leads.at(-1)).toBe(-0.333);
    expect([values.mark1Start, values.mark2Start]).toEqual([0.769, 0]);
    expect(() => bound(entry, {}, 0, during({ shots: [] }))).toThrow('The game has no play by play yet');
  });

  test('the press conference lists the featured side’s top two scorers, or the players named', () => {
    const live = context.live?.sport === 'basketball' ? context.live : undefined;
    if (!live) throw new Error('The demo game has no live state');
    const line = (pts: number, fgm: number) => basketball.StatLine.parse({ pts, fgm, fga: fgm + 2, ftm: 1, fta: 2 });
    const players = {
      [REED]: line(18, 6),
      ['drexel-mbb@2026-27/hipps' as PlayerId]: line(18, 7),
      ['drexel-mbb@2026-27/tingler' as PlayerId]: line(9, 3),
      ['saint-josephs-mbb@2026-27/carey' as PlayerId]: line(30, 10),
    };
    const at = { ...context, live: { ...live, players } };
    const pc = BASKETBALL_V2['basketball-v2/press-conference'];
    const lines = (params: unknown) => {
      const values = bound(pc, params, 0, at);
      return [values.playerLine1, values.playerLine2, values.playerLine3];
    };
    expect(lines({})).toEqual(['HIPPS 18 PTS, 7-9 FG, 1-2 FT', 'J. REED 18 PTS, 6-8 FG, 1-2 FT', '']);
    expect(lines({ side: 'away' })[0]).toBe('CAREY 30 PTS, 10-12 FG, 1-2 FT');
    expect(lines({ players: ['drexel-mbb@2026-27/tingler'] })).toEqual(['TINGLER 9 PTS, 3-5 FG, 1-2 FT', '', '']);
  });

  test('the halftime slate names each team’s leaders tonight and opens the window on request', () => {
    const live = context.live?.sport === 'basketball' ? context.live : undefined;
    if (!live) throw new Error('The demo game has no live state');
    const line = (pts: number, reb: number, ast: number) => basketball.StatLine.parse({ pts, reb, ast });
    const players = {
      [REED]: line(18, 7, 4),
      ['drexel-mbb@2026-27/hipps' as PlayerId]: line(18, 3, 0),
      ['drexel-mbb@2026-27/tingler' as PlayerId]: line(9, 9, 0),
      ['saint-josephs-mbb@2026-27/carey' as PlayerId]: line(30, 0, 0),
    };
    const slate = BASKETBALL_V2['basketball-v2/halftime-slate'];
    const values = (params: unknown) => bound(slate, params, 0, { ...context, live: { ...live, players } });
    const rows = (side: 'away' | 'home', params: unknown = {}) => {
      const v = values(params) as Record<string, unknown>;
      return [1, 2, 3].map((n) => [v[`${side}Leader${n}Label`], v[`${side}Leader${n}Name`], v[`${side}Leader${n}Value`]]);
    };
    // Hipps ties Reed on points and wins by name; nobody has a Saint Joseph’s rebound or assist.
    expect(rows('home')).toEqual([['POINTS', 'HIPPS', '18'], ['REBOUNDS', 'TINGLER', '9'], ['ASSISTS', 'J. REED', '4']]);
    expect(rows('away')).toEqual([['POINTS', 'CAREY', '30'], ['', '', ''], ['', '', '']]);
    expect([values({}).showWindow, values({ window: 'open' }).showWindow]).toEqual([false, true]);
    expect(values({ title: 'Second half next' }).title).toBe('SECOND HALF NEXT');
  });

  test('the press conference shows the date with its ordinal and the featured team’s next game', () => {
    const pc = BASKETBALL_V2['basketball-v2/press-conference'];
    expect(bound(pc, {}, 0).date).toBe('NOVEMBER 8TH 2026');
    expect(bound(pc, {}, 0).nextGameLabel).toBe('');
    expect([bound(pc, {}, 0).nextGameOpponent, bound(pc, {}, 0).nextGameDate]).toEqual(['', '']);
    const game = (id: string, startsAt: string, away: string, home: string) =>
      Game.parse({ id: `2026-27/${id}`, seasonId: '2026-27', program: 'mbb', awayTeamId: away, homeTeamId: home, startsAt });
    const later = [
      game('2026-12-02/drexel-mbb.at.saint-josephs-mbb', '2026-12-02T19:00:00-05:00', 'drexel-mbb', 'saint-josephs-mbb'),
      game('2026-11-14/saint-josephs-mbb.at.drexel-mbb', '2026-11-14T19:00:00-05:00', 'saint-josephs-mbb', 'drexel-mbb'),
    ];
    const world = indexWorld({ ...context.world.snapshot, entities: { ...context.world.snapshot.entities, game: [...context.world.snapshot.entities.game, ...later] } });
    const values = (params: unknown) => bound(pc, params, 0, { ...context, world });
    expect([values({}).nextGameLabel, values({}).nextGameOpponent, values({}).nextGameDate]).toEqual(['NEXT GAME', "VS SAINT JOSEPH'S", '11/14/26']);
    expect(values({ side: 'away' }).nextGameOpponent).toBe('AT DREXEL');
    expect(values({ side: 'away' }).nextGameDate).toBe('11/14/26');
  });

  test('Next moves a stepped graphic: the answer, then the home team', () => {
    expect(bound(BASKETBALL_V2['basketball-v2/burning-question'], { question: 'Q', answer: 'A', team: 'drexel-mbb' }, 0).showAnswer).toBe(false);
    expect(bound(BASKETBALL_V2['basketball-v2/burning-question'], { question: 'Q', answer: 'A', team: 'drexel-mbb' }, 1).showAnswer).toBe(true);
    expect(bound(BASKETBALL_V2['basketball-v2/starting-five'], {}, 1).step).toBe(1);
    expect(bound(BASKETBALL_V2['basketball-v2/halftime-adjustments'], BASKETBALL_V2['basketball-v2/halftime-adjustments'].demo, 1).step).toBe(1);
  });

  test('the player features play the player’s motion headshot over their still', () => {
    const url = Url.parse('/assets/motion/reed.webm');
    const player = context.world.snapshot.entities.player.map((row) => (row.id === REED ? { ...row, motionHeadshot: url } : row));
    const world = indexWorld({ ...context.world.snapshot, entities: { ...context.world.snapshot.entities, player } });
    for (const entry of [BASKETBALL_V2['basketball-v2/player-to-watch'], BASKETBALL_V2['basketball-v2/player-of-the-game']]) {
      expect(entry.overlay?.source(entry.params.parse({ player: REED }), { ...context, world, sponsor: undefined })).toBe(url);
      expect(entry.overlay?.source(entry.params.parse({ player: REED }), { ...context, sponsor: undefined })).toBeNull();
    }
  });
});

test('the demo show’s rundown cues every graphic the free panel lacks, each ready to air', async () => {
  const context = await seededContext();
  const view = viewShow({ registry: BASKETBALL_V2, state: EMPTY_SHOW, operator: OperatorId.parse('golden'), operators: [], revision: context.world.revision, context });
  const aired = [...new Set([...view.free, ...view.rundown].map((cue) => cue.graphic))].sort();
  expect(aired).toEqual(ENTRIES.map((entry) => entry.id).sort());
  expect(view.rundown.filter((cue) => cue.error).map((cue) => `${cue.graphic}: ${cue.error}`)).toEqual([]);
});

test('a nationally ranked team carries its rank wherever a graphic names it', async () => {
  const seeded = await seededContext();
  const drexel = seeded.game!.sides.home.team.id;
  const { snapshot } = seeded.world;
  const teamSeason = snapshot.entities.teamSeason.map((each) => (each.teamId === drexel ? { ...each, nationalRank: 14 } : each));
  const world = indexWorld({ ...snapshot, entities: { ...snapshot.entities, teamSeason } });
  const context = showContext({ world, gameId: seeded.game!.game.id, live: seeded.live ? () => seeded.live : () => undefined, now: seeded.now });
  const bound = (id: string): Record<string, unknown> => {
    const entry = ENTRIES.find((each) => each.id === `basketball-v2/${id}`)!;
    return bindValues(entry, { graphic: GraphicId.parse(entry.id), params: entry.params.parse(entry.demo), step: 0, overrides: {} }, context);
  };
  for (const id of ['matchup-locator', 'matchup-locator-lower-third', 'halftime-statistics', 'halftime-slate', 'halftime-adjustments', 'starting-five', 'coming-up-next', 'big5-stakes']) {
    expect(bound(id), id).toMatchObject({ awaySchool: "SAINT JOSEPH'S", homeSchool: '#14 DREXEL' });
  }
  expect(bound('team-lower-third').school).toBe('#14 DREXEL');
  expect(bound('scorebug')).toMatchObject({ awayRank: '', homeRank: '#14', homeAcronym: 'DREX' });
});
