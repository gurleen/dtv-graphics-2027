import { describe, expect, test } from 'bun:test';
import { GameId, PlayerId, SourceId } from '../ids';
import { basketball, GameLive, SPORT_MODULES } from './index';

const {
  applyBasketball, formatGameClock, formatShotClock, initialBasketball, nextDisplayChange, OPERATOR, periodLabel,
  PLAYER_GAME_STATS, PLAYER_SEASON_STATS, positionName, statusLine, StatLine,
} = basketball;
type BasketballLive = basketball.BasketballLive;
type BasketballCommand = basketball.BasketballCommand;
type Clock = basketball.Clock;

const NOW = 1_700_000_000_000;
const GAME = GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb');
const STATCREW = SourceId.parse('statcrew');
const ALLSPORT = SourceId.parse('allsport');
const REED = PlayerId.parse('drexel-mbb@2026-27/reed-josh');
const five = (team: string) => ['a', 'b', 'c', 'd', 'e'].map((name) => PlayerId.parse(`${team}@2026-27/${name}`));

const stopped = (remainingMs: number): Clock => ({ running: false, remainingMs });
const running = (remainingMs: number, since = NOW): Clock => ({ running: true, remainingMs, since });

/** A live game in the second half: clock stopped at 13:59, shot clock at 24, Reed with a line. */
const BASE: BasketballLive = {
  ...initialBasketball(GAME, 'mbb'),
  phase: 'live',
  period: 2,
  clock: stopped(839_000),
  shotClock: stopped(24_000),
  score: { away: 68, home: 72 },
  team: { away: StatLine.parse({}), home: StatLine.parse({ pts: 72, fgm: 20 }) },
  players: { [REED]: StatLine.parse({ pts: 18, reb: 7 }) },
};

const apply = (live: BasketballLive, command: BasketballCommand, source = OPERATOR, now = NOW) =>
  applyBasketball(live, command, { source, now });

const applied = (live: BasketballLive, command: BasketballCommand, now = NOW) => {
  const result = apply(live, command, OPERATOR, now);
  if (!result.ok) throw new Error(`refused: ${result.group}`);
  return result.live;
};

describe('applyBasketball: each command is an absolute write', () => {
  const cases: readonly [string, BasketballLive, BasketballCommand, Partial<BasketballLive>][] = [
    ['score sets a side', BASE, { type: 'score', side: 'home', value: 74 }, { score: { away: 68, home: 74 } }],
    ['clock start anchors both clocks at now', BASE, { type: 'clock', action: 'start' }, { clock: running(839_000), shotClock: running(24_000) }],
    [
      'clock start leaves a running clock alone',
      { ...BASE, clock: running(839_000, NOW - 2_000), shotClock: running(24_000, NOW - 2_000) },
      { type: 'clock', action: 'start' },
      {},
    ],
    [
      'clock stop freezes the time left at now',
      { ...BASE, clock: running(839_000, NOW - 1_500), shotClock: running(24_000, NOW - 1_500) },
      { type: 'clock', action: 'stop' },
      { clock: stopped(837_500), shotClock: stopped(22_500) },
    ],
    ['clock stop leaves a stopped clock alone', BASE, { type: 'clock', action: 'stop' }, {}],
    ['clock stop with no shot clock keeps it blank', { ...BASE, shotClock: null }, { type: 'clock', action: 'stop' }, {}],
    ['clockSet re-anchors a running clock at now', { ...BASE, clock: running(839_000, NOW - 5_000) }, { type: 'clockSet', remainingMs: 522_000 }, { clock: running(522_000) }],
    ['clockSet keeps a stopped clock stopped', BASE, { type: 'clockSet', remainingMs: 522_000 }, { clock: stopped(522_000) }],
    ['clockSet can start the clock, and the shot clock with it', BASE, { type: 'clockSet', remainingMs: 522_000, running: true }, { clock: running(522_000), shotClock: running(24_000) }],
    [
      'clockSet can stop the clock, and the shot clock with it',
      { ...BASE, clock: running(839_000, NOW - 1_500), shotClock: running(24_000, NOW - 1_500) },
      { type: 'clockSet', remainingMs: 500_000, running: false },
      { clock: stopped(500_000), shotClock: stopped(22_500) },
    ],
    ['shotClock follows a running game clock', { ...BASE, clock: running(839_000, NOW - 5_000) }, { type: 'shotClock', remainingMs: 30_000 }, { shotClock: running(30_000) }],
    ['shotClock follows a stopped game clock', BASE, { type: 'shotClock', remainingMs: 30_000 }, { shotClock: stopped(30_000) }],
    ['shotClock null blanks it', BASE, { type: 'shotClock', remainingMs: null }, { shotClock: null }],
    ['period', BASE, { type: 'period', period: 3 }, { period: 3 }],
    ['phase', BASE, { type: 'phase', phase: 'halftime' }, { phase: 'halftime' }],
    ['timeouts', BASE, { type: 'timeouts', side: 'away', remaining: 3 }, { timeouts: { away: 3, home: 4 } }],
    ['bonus', BASE, { type: 'bonus', side: 'home', value: true }, { bonus: { away: false, home: true } }],
    ['possession', BASE, { type: 'possession', side: 'home' }, { possession: 'home' }],
    ['possession can be cleared', { ...BASE, possession: 'away' }, { type: 'possession', side: null }, { possession: null }],
    ['starters', BASE, { type: 'starters', side: 'away', players: five('saint-josephs-mbb') }, { starters: { away: five('saint-josephs-mbb'), home: [] } }],
    ['onCourt names one side’s five', BASE, { type: 'onCourt', side: 'home', players: five('drexel-mbb') }, { onCourt: { away: [], home: five('drexel-mbb') } }],
    ['onCourt can be cleared', { ...BASE, onCourt: { away: five('saint-josephs-mbb'), home: five('drexel-mbb') } }, { type: 'onCourt', side: 'away', players: [] }, { onCourt: { away: [], home: five('drexel-mbb') } }],
    [
      'teamLine writes only the counts it names',
      BASE,
      { type: 'teamLine', side: 'home', line: { fgm: 21, fga: 40 } },
      { team: { away: StatLine.parse({}), home: StatLine.parse({ pts: 72, fgm: 21, fga: 40 }) } },
    ],
    [
      'pointsFrom writes one side',
      BASE,
      { type: 'pointsFrom', side: 'home', points: { paint: 30, turnovers: 12, secondChance: 8, fastBreak: 4, bench: 21 } },
      { pointsFrom: { away: null, home: { paint: 30, turnovers: 12, secondChance: 8, fastBreak: 4, bench: 21 } } },
    ],
    ['playerLine writes over an existing line', BASE, { type: 'playerLine', player: REED, line: { ast: 4 } }, { players: { [REED]: StatLine.parse({ pts: 18, reb: 7, ast: 4 }) } }],
    [
      'playerLine starts a new line at zero',
      BASE,
      { type: 'playerLine', player: five('drexel-mbb')[1]!, line: { pts: 2 } },
      { players: { [REED]: StatLine.parse({ pts: 18, reb: 7 }), [five('drexel-mbb')[1]!]: StatLine.parse({ pts: 2 }) } },
    ],
    ['authority hands a group to a feed', BASE, { type: 'authority', group: 'score', source: STATCREW }, { authority: { clock: OPERATOR, score: STATCREW, stats: OPERATOR } }],
  ];

  test.each(cases)('%s', (_name, before, command, changes) => {
    expect(applied(before, command)).toEqual({ ...before, ...changes });
  });

  test('applying the same command twice changes nothing more', () => {
    const commands: BasketballCommand[] = [
      { type: 'score', side: 'home', value: 74 },
      { type: 'clock', action: 'start' },
      { type: 'teamLine', side: 'home', line: { fgm: 21 } },
      { type: 'playerLine', player: REED, line: { ast: 4 } },
    ];
    for (const command of commands) {
      const once = applied(BASE, command);
      expect(applied(once, command)).toEqual(once);
    }
  });

  test('every command result is a valid live state', () => {
    for (const [, before, command] of cases) expect(GameLive.parse(applied(before, command))).toEqual(applied(before, command));
  });
});

describe('applyBasketball: stage override', () => {
  const fed = applied(BASE, { type: 'authority', group: 'clock', source: ALLSPORT });
  const write = (live: BasketballLive, command: BasketballCommand, source: SourceId) => {
    const result = apply(live, command, source);
    if (!result.ok) throw new Error(`refused: ${result.group}`);
    return result.live;
  };
  const halftime = write(fed, { type: 'stageOverride', stage: { period: 2, phase: 'halftime' } }, OPERATOR);

  test('the operator overrides the period of a game a feed clocks', () => {
    expect(halftime).toMatchObject({ phase: 'halftime', period: 2, overridden: { phase: 'live', period: 2 } });
  });

  test("the feed's writes wait under the override, and clearing it restores them", () => {
    const moved = write(write(halftime, { type: 'period', period: 3 }, ALLSPORT), { type: 'phase', phase: 'live' }, ALLSPORT);
    expect(moved).toMatchObject({ phase: 'halftime', period: 2, overridden: { phase: 'live', period: 3 } });
    expect(write(moved, { type: 'stageOverride', stage: null }, OPERATOR)).toMatchObject({ phase: 'live', period: 3, overridden: null });
  });

  test("a second override keeps the feed's values, not the first override", () => {
    const final = write(halftime, { type: 'stageOverride', stage: { period: 2, phase: 'final' } }, OPERATOR);
    expect(final).toMatchObject({ phase: 'final', overridden: { phase: 'live', period: 2 } });
  });

  test('clearing with nothing overridden changes nothing', () => {
    expect(write(fed, { type: 'stageOverride', stage: null }, OPERATOR)).toEqual(fed);
  });

  test('only the operator overrides', () => {
    expect(apply(fed, { type: 'stageOverride', stage: null }, ALLSPORT)).toEqual({ ok: false, reason: 'not-authority', group: 'operator' });
  });
});

describe('applyBasketball: authority', () => {
  const fed = applied(BASE, { type: 'authority', group: 'score', source: STATCREW });

  test('a feed may not write a group it does not hold', () => {
    expect(apply(BASE, { type: 'score', side: 'home', value: 74 }, STATCREW)).toEqual({ ok: false, reason: 'not-authority', group: 'score' });
  });

  test('a feed writes the group handed to it, and the operator then may not', () => {
    const result = apply(fed, { type: 'score', side: 'home', value: 74 }, STATCREW);
    expect(result.ok && result.live.score.home).toBe(74);
    expect(apply(fed, { type: 'possession', side: 'home' }, OPERATOR)).toEqual({ ok: false, reason: 'not-authority', group: 'score' });
  });

  test('timeouts and bonus are written by the stats holder, StatCrew, not the score holder, AllSport', () => {
    const split = applied(applied(BASE, { type: 'authority', group: 'score', source: ALLSPORT }), { type: 'authority', group: 'stats', source: STATCREW });
    for (const command of [{ type: 'timeouts', side: 'home', remaining: 2 }, { type: 'bonus', side: 'home', value: true }] as const) {
      expect(apply(split, command, ALLSPORT)).toEqual({ ok: false, reason: 'not-authority', group: 'stats' });
      expect(apply(split, command, STATCREW).ok).toBe(true);
    }
  });

  test('the feed still may not write the groups it was not given', () => {
    expect(apply(fed, { type: 'clock', action: 'start' }, STATCREW)).toEqual({ ok: false, reason: 'not-authority', group: 'clock' });
  });

  test('only the operator hands a group over or takes it back', () => {
    expect(apply(fed, { type: 'authority', group: 'stats', source: STATCREW }, STATCREW)).toEqual({ ok: false, reason: 'not-authority', group: 'operator' });
    expect(applied(fed, { type: 'authority', group: 'score', source: OPERATOR }).authority.score).toBe(OPERATOR);
  });

  test('a hand-back from a feed moves the group only while that feed still holds it', () => {
    expect(applied(fed, { type: 'authority', group: 'score', source: OPERATOR, from: STATCREW }).authority.score).toBe(OPERATOR);
    const taken = applied(fed, { type: 'authority', group: 'score', source: ALLSPORT });
    expect(applied(taken, { type: 'authority', group: 'score', source: OPERATOR, from: STATCREW }).authority.score).toBe(ALLSPORT);
  });
});

describe('nextDisplayChange', () => {
  const cases: readonly [string, Clock, basketball.ClockDisplay, number | null][] = [
    ['a stopped clock never changes', stopped(839_000), 'game', null],
    ['an expired clock never changes', running(0), 'game', null],
    ['above a minute, on a whole second', running(839_000), 'game', NOW + 1],
    ['above a minute, mid-second', running(839_500), 'game', NOW + 501],
    ['above a minute, run down since an earlier anchor', running(840_000, NOW - 400), 'game', NOW + 601],
    ['at exactly a minute, the next instant switches to tenths', running(60_000), 'game', NOW + 1],
    ['just above a minute, at the switch to tenths', running(60_500), 'game', NOW + 501],
    ['below a minute, by tenths', running(59_999), 'game', NOW + 100],
    ['below a minute, mid-tenth', running(4_350), 'game', NOW + 51],
    ['under a tenth, at zero', running(99), 'game', NOW + 99],
    ['the shot clock on a whole second', running(24_000), 'shot', NOW + 1_000],
    ['the shot clock mid-second', running(23_500), 'shot', NOW + 500],
    ['the shot clock at its last millisecond', running(1), 'shot', NOW + 1],
    ['a stopped shot clock never changes', stopped(24_000), 'shot', null],
  ];

  const text = (clock: Clock, display: basketball.ClockDisplay, at: number) => {
    const remaining = basketball.remainingAt(clock, at);
    if (display === 'shot') return formatShotClock(remaining);
    return `${formatGameClock(remaining)} ${remaining === 0 ? 'end' : ''}`;
  };

  test.each(cases)('%s', (_name, clock, display, expected) => {
    expect(nextDisplayChange(clock, NOW, display)).toBe(expected);
  });

  test.each(cases.filter(([, , , expected]) => expected !== null))('%s: the text holds until then and changes at it', (_name, clock, display, expected) => {
    expect(text(clock, display, expected! - 1)).toBe(text(clock, display, NOW));
    expect(text(clock, display, expected!)).not.toBe(text(clock, display, NOW));
  });

  test('the sport module wakes for whichever clock changes first', () => {
    const live = { ...BASE, clock: running(839_500), shotClock: running(23_200) };
    expect(SPORT_MODULES.basketball.nextChange(live, NOW)).toBe(NOW + 200);
    expect(SPORT_MODULES.basketball.nextChange({ ...live, shotClock: null }, NOW)).toBe(NOW + 501);
    expect(SPORT_MODULES.basketball.nextChange(BASE, NOW)).toBeNull();
  });
});

describe('broadcast formatting', () => {
  test.each([
    [839_000, '13:59'],
    [60_000, '1:00'],
    [59_999, '59.9'],
    [4_300, '4.3'],
    [0, '0.0'],
  ])('game clock %p reads %p', (remaining, shown) => {
    expect(formatGameClock(remaining)).toBe(shown);
  });

  test.each([
    [24_000, '24'],
    [23_001, '24'],
    [23_000, '23'],
    [1, '1'],
    [0, '0'],
  ])('shot clock %p reads %p', (remaining, shown) => {
    expect(formatShotClock(remaining)).toBe(shown);
  });

  test('period labels per program', () => {
    expect([1, 2, 3, 4].map((period) => periodLabel('mbb', period))).toEqual(['1st Half', '2nd Half', 'OT', '2OT']);
    expect([1, 2, 3, 4, 5].map((period) => periodLabel('wbb', period))).toEqual(['1st Qtr', '2nd Qtr', '3rd Qtr', '4th Qtr', 'OT']);
  });

  test('the status line', () => {
    expect(statusLine('mbb', { ...BASE, clock: stopped(522_000) }, NOW)).toBe('8:42 2nd Half');
    expect(statusLine('mbb', { ...BASE, period: 1, clock: running(1_000, NOW - 1_000) }, NOW)).toBe('End of 1st Half');
    expect(statusLine('mbb', { ...BASE, phase: 'halftime' }, NOW)).toBe('Halftime');
    expect(statusLine('wbb', { ...BASE, phase: 'final' }, NOW)).toBe('Final');
    expect(statusLine('mbb', { ...BASE, phase: 'start', clock: stopped(1_200_000) }, NOW)).toBe('Start of 2nd Half');
    expect(statusLine('wbb', { ...BASE, phase: 'end', period: 3, clock: stopped(4_000) }, NOW)).toBe('End of 3rd Qtr');
  });

  test('the scorebug period is short between periods', () => {
    expect(basketball.bugPeriod('mbb', { phase: 'start', period: 2 })).toBe('2nd Half');
    expect(basketball.bugPeriod('mbb', { phase: 'end', period: 1 })).toBe('End 1st');
    expect(basketball.bugPeriod('wbb', { phase: 'end', period: 6 })).toBe('End 2OT');
    expect(basketball.bugPeriod('mbb', { phase: 'halftime', period: 1 })).toBe('Half');
  });

  test('positions and stat catalogues', () => {
    expect(positionName('G/F')).toBe('Guard/Forward');
    expect(positionName('C')).toBe('Center');
    const season = { sport: 'basketball' as const, gp: 20, totals: StatLine.parse({ pts: 368, reb: 144, ast: 62, fgm: 132, fga: 274 }) };
    expect(PLAYER_SEASON_STATS.ppg.value(season)).toBe('18.4');
    expect(PLAYER_SEASON_STATS.fgPct.value(season)).toBe('48.2%');
    expect(PLAYER_SEASON_STATS.tpPct.value(season)).toBe('-');
    expect(PLAYER_GAME_STATS.threes.value(StatLine.parse({ tpm: 3, tpa: 5 }))).toBe('3-5');
  });

  test('relevant stats skip zeros, most important first, points leading', () => {
    const { relevantStats } = basketball;
    expect(relevantStats(PLAYER_GAME_STATS, StatLine.parse({ pts: 12, ast: 4, stl: 2, blk: 1, fgm: 5, fga: 9, tpa: 3 }))).toEqual(['pts', 'ast', 'blk', 'stl']);
    expect(relevantStats(PLAYER_GAME_STATS, StatLine.parse({ reb: 3, fga: 2 }))).toEqual(['reb']);
    expect(relevantStats(PLAYER_GAME_STATS, StatLine.parse({}))).toEqual([]);
    const season = { sport: 'basketball' as const, gp: 20, totals: StatLine.parse({ pts: 368, reb: 144, fgm: 132, fga: 274, tpa: 10 }) };
    expect(relevantStats(PLAYER_SEASON_STATS, season)).toEqual(['ppg', 'rpg', 'fgPct']);
    expect(relevantStats(PLAYER_SEASON_STATS, { ...season, gp: 0, totals: StatLine.parse({}) })).toEqual([]);
  });
});

describe('two teams compared', () => {
  const { aheadOn, figureText, TEAM_GAME_STATS } = basketball;
  const tonight = (away: object, home: object): BasketballLive => ({ ...BASE, team: { away: StatLine.parse(away), home: StatLine.parse(home) } });

  test('a count goes to the higher, except that fewer turnovers and fouls lead', () => {
    const live = tonight({ reb: 31, to: 9, pf: 14 }, { reb: 28, to: 12, pf: 14 });
    expect(aheadOn(live, 'reb')).toBe('away');
    expect(aheadOn(live, 'to')).toBe('away');
    expect(aheadOn(live, 'pf')).toBeNull();
  });

  test('shooting goes by percentage, not makes', () => {
    expect(aheadOn(tonight({ fgm: 12, fga: 30 }, { fgm: 11, fga: 20 }), 'fg')).toBe('home');
  });

  test('two teams whose percentages print the same are level', () => {
    expect(aheadOn(tonight({ fgm: 12, fga: 28 }, { fgm: 13, fga: 30 }), 'fg')).toBeNull();
  });

  test('a team with no attempts has nothing to compare', () => {
    expect(aheadOn(tonight({}, { ftm: 3, fta: 4 }), 'ft')).toBeNull();
  });

  test('where points came from is unknown until a feed counts it', () => {
    expect(TEAM_GAME_STATS.bench.figure(BASE, 'home')).toBeNull();
    expect(aheadOn(BASE, 'bench')).toBeNull();
    const counted = { paint: 30, turnovers: 12, secondChance: 8, fastBreak: 4, bench: 0 };
    const live: BasketballLive = { ...BASE, pointsFrom: { away: counted, home: { ...counted, bench: 21 } } };
    expect(TEAM_GAME_STATS.bench.figure(live, 'away')).toBe(0);
    expect(aheadOn(live, 'bench')).toBe('home');
  });

  test('figures as they print', () => {
    expect(figureText(17)).toBe('17');
    expect(figureText({ made: 12, attempted: 28 })).toBe('12-28');
  });
});

describe('the shot clock stops when the game clock expires', () => {
  const lastSeconds: BasketballLive = { ...BASE, clock: running(5_000), shotClock: running(24_000) };

  test('it reads what it read at the buzzer, not what it would read now', () => {
    expect(basketball.shotClockAt(lastSeconds, NOW + 3_000)).toBe(21_000);
    expect(basketball.shotClockAt(lastSeconds, NOW + 8_000)).toBe(19_000);
  });

  test('it shows nothing at halftime or after the final', () => {
    expect(basketball.shotClockAt({ ...lastSeconds, phase: 'halftime' }, NOW)).toBeNull();
    expect(basketball.shotClockAt({ ...lastSeconds, phase: 'final' }, NOW)).toBeNull();
    expect(basketball.shotClockAt({ ...lastSeconds, phase: 'start' }, NOW)).toBeNull();
    expect(basketball.shotClockAt({ ...lastSeconds, phase: 'end' }, NOW)).toBeNull();
  });

  test('the server stops re-projecting it at the buzzer', () => {
    expect(basketball.nextShotClockChange(lastSeconds, NOW + 4_500)).toBe(NOW + 5_000);
    expect(basketball.nextShotClockChange(lastSeconds, NOW + 5_000)).toBeNull();
    expect(SPORT_MODULES.basketball.nextChange(lastSeconds, NOW + 6_000)).toBeNull();
  });

  test('stopping the clocks after the buzzer keeps the shot clock at its buzzer value', () => {
    expect(applied(lastSeconds, { type: 'clock', action: 'stop' }, NOW + 8_000)).toMatchObject({ clock: stopped(0), shotClock: stopped(19_000) });
  });
});

type Shot = basketball.Shot;
/** A shot at `clock` (`m:ss`) in `period`. */
const shot = (side: Shot['side'], clock: string, value: Shot['value'], made: boolean, period = 1): Shot => {
  const [minutes, seconds] = clock.split(':').map(Number);
  return { period, remainingMs: (minutes! * 60 + seconds!) * 1000, side, value, made };
};
const at = (clock: string, shots: Shot[], period = 1): BasketballLive => {
  const [minutes, seconds] = clock.split(':').map(Number);
  return { ...BASE, period, clock: stopped((minutes! * 60 + seconds!) * 1000), shots };
};

describe('insights', () => {
  const { insights, playedMs, formatSpan } = basketball;
  const said = (found: readonly basketball.Insight[]) => found.map(({ headline, detail }) => `${headline} ${detail}`);
  const texts = (live: BasketballLive, side: Shot['side'] = 'home') => said(insights('mbb', live, side, NOW));

  test('game time runs on through periods and overtime', () => {
    expect(playedMs('mbb', 1, 20 * 60_000)).toBe(0);
    expect(playedMs('mbb', 2, 10 * 60_000)).toBe(30 * 60_000);
    expect(playedMs('mbb', 3, 0)).toBe(45 * 60_000);
    expect(playedMs('wbb', 3, 5 * 60_000)).toBe(25 * 60_000);
    expect(formatSpan(311_900)).toBe('5:11');
  });

  test('nothing without shots', () => {
    expect(insights('mbb', BASE, 'home', NOW)).toEqual([]);
  });

  test('an 11-2 run, counted from its first basket to now', () => {
    const shots = [
      shot('away', '15:00', 2, true),
      shot('home', '12:31', 3, true),
      shot('away', '12:00', 2, true),
      shot('home', '11:40', 2, true),
      shot('home', '11:00', 3, true),
      shot('home', '10:30', 3, true),
    ];
    expect(texts(at('10:00', shots))).toEqual(['11-2 run over 2:31']);
    expect(texts(at('10:00', shots), 'away')).toEqual(['2:00 scoring drought']);
  });

  test('a run ends with a scoring drought, and spans at most 8:00', () => {
    const shots = [shot('home', '19:00', 3, true), shot('home', '18:30', 3, true), shot('home', '18:00', 2, true)];
    expect(texts(at('16:00', shots))).toEqual(['2:00 scoring drought']);
    const slow = [shot('home', '19:00', 3, true), shot('home', '15:00', 3, true), shot('home', '11:30', 2, true)];
    // 8-0 from 19:00 spans 8:30; from 15:00 it is only 5-0.
    expect(texts(at('10:30', slow))).toEqual([]);
  });

  test('a 20-12 lead is not a run', () => {
    const shots = [...Array(10)].map((_, index) => shot(index % 5 < 3 ? 'home' : 'away', `${19 - index}:00`, 2, true));
    expect(texts(at('10:00', shots)).filter((text) => text.includes('run'))).toEqual([]);
  });

  test('a scoring drought, and a field goal drought free throws broke', () => {
    const shots = [shot('home', '18:00', 2, true), shot('away', '17:00', 2, false), shot('home', '15:00', 1, true), shot('home', '14:00', 2, false)];
    expect(texts(at('12:00', shots))).toEqual(['3:00 scoring drought', '6:00 without a field goal']);
    // With no free throws since the basket, the field goal drought is the scoring drought and is not repeated.
    expect(texts(at('15:30', [shot('home', '18:00', 2, true)]))).toEqual(['2:30 scoring drought']);
  });

  test('a drought pauses at halftime', () => {
    expect(texts(at('19:00', [shot('home', '1:00', 2, true)], 2))).toEqual(['2:00 scoring drought']);
  });

  test('field goal streaks: in a row, then a near-empty or near-full window', () => {
    const misses = [...Array(8)].map((_, index) => shot('home', `${19 - index}:30`, 2, false));
    expect(texts(at('11:30', [shot('home', '19:50', 2, true), ...misses]))).toContain('0 of last 8 field goals');
    const hot = [shot('home', '19:50', 2, false), ...[...Array(7)].map((_, index) => shot('home', `${19 - index}:00`, 2, true))];
    expect(texts(at('12:59', hot))).toContain('7 of last 7 field goals');
    const even = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1].map((made, index) => shot('home', `${19 - index}:00`, 2, made > 0));
    expect(texts(at('10:00', even)).filter((text) => text.endsWith('field goals'))).toEqual([]);
    const cold = [true, false, false, true, false, false, false, false, false].map((made, index) => shot('home', `${19 - index}:00`, 2, made));
    expect(texts(at('11:00', cold))).toContain('1 of last 8 field goals');
  });

  test('the clock behind the last play reads as the last play', () => {
    expect(texts(at('20:00', [shot('home', '16:00', 3, true), shot('home', '15:00', 2, true), shot('home', '14:00', 2, true)]))).toEqual(['7-0 run over 2:00']);
  });

  test('spans count up with the running game clock', () => {
    const live = { ...BASE, period: 1, clock: running(12 * 60_000), shots: [shot('home', '15:00', 2, true)] };
    expect(said(insights('mbb', live, 'home', NOW))).toEqual(['3:00 scoring drought']);
    expect(said(insights('mbb', live, 'home', NOW + 11_000))).toEqual(['3:11 scoring drought']);
  });

  test('spans tick with the displayed game clock, not a beat after it', () => {
    const live = { ...BASE, period: 1, clock: running(12 * 60_000), shots: [shot('home', '15:00', 2, true)] };
    const read = (after: number) => [
      basketball.formatGameClock(basketball.remainingAt(live.clock, NOW + after)),
      ...said(insights('mbb', live, 'home', NOW + after)),
    ];
    expect(read(1)).toEqual(['11:59', '3:01 scoring drought']);
    expect(read(999)).toEqual(['11:59', '3:01 scoring drought']);
    expect(read(1_001)).toEqual(['11:58', '3:02 scoring drought']);
  });

  test('after the cue, the basket that ends a span stops it instead of dropping it', () => {
    const cued = [shot('home', '15:00', 2, true), shot('away', '14:00', 2, true)];
    const after = [...cued, shot('home', '11:49', 3, true)];
    // Cued with two shots: the drought ran from 15:00 to the basket at 11:49.
    expect(said(insights('mbb', at('11:00', after), 'home', NOW, 2))).toEqual(['3:11 scoring drought']);
    expect(texts(at('11:00', after))).toEqual([]);
    const run = [shot('home', '13:00', 3, true), shot('home', '12:30', 2, true), shot('home', '12:00', 2, true)];
    const broken = [...run, shot('home', '11:00', 2, true), shot('away', '10:15', 2, true)];
    // The home basket after the cue joins the run; the away basket ends it at 10:15.
    expect(said(insights('mbb', at('9:00', broken), 'home', NOW, 3))).toEqual(['9-0 run over 2:45']);
  });

  test('officials is an absolute write in the stats group', () => {
    expect(applied(BASE, { type: 'officials', names: ['Ed Corliss'] }).officials).toEqual(['Ed Corliss']);
    expect(apply({ ...BASE, authority: { ...BASE.authority, stats: STATCREW } }, { type: 'officials', names: [] })).toEqual({ ok: false, reason: 'not-authority', group: 'stats' });
  });

  test('shots is an absolute write in the stats group', () => {
    const shots = [shot('home', '18:00', 2, true)];
    expect(applied(BASE, { type: 'shots', shots }).shots).toEqual(shots);
    expect(apply({ ...BASE, authority: { ...BASE.authority, stats: STATCREW } }, { type: 'shots', shots })).toEqual({ ok: false, reason: 'not-authority', group: 'stats' });
  });
});

describe('game flow', () => {
  const { gameFlow, pointsByPeriod } = basketball;
  /** Away by 2, home by 1, level, home by 2, away by 1: a minute each, then a minute more. */
  const seesaw = [
    shot('away', '19:00', 2, true),
    shot('home', '18:00', 3, true),
    shot('home', '17:30', 3, false),
    shot('away', '17:00', 1, true),
    shot('home', '16:00', 2, true),
    shot('away', '15:00', 3, true),
  ];
  const minutes = (count: number) => count * 60_000;

  test('nothing to show before a basket', () => {
    expect(gameFlow('mbb', at('19:00', []), NOW, 7)).toBeNull();
    expect(gameFlow('mbb', at('19:00', [shot('home', '19:30', 2, false)]), NOW, 7)).toBeNull();
  });

  test('each moment shows the widest lead since the one before, and the last the lead now', () => {
    expect(gameFlow('mbb', at('14:00', seesaw), NOW, 7)!.leads).toEqual([0, 2, 2, -1, -2, -2, 1]);
    // Three minutes apart, the middle moment still shows the early 2 the home team had erased by then.
    expect(gameFlow('mbb', at('14:00', seesaw), NOW, 3)!.leads).toEqual([0, 2, 1]);
  });

  test('largest leads, time in front, lead changes and ties', () => {
    expect(gameFlow('mbb', at('14:00', seesaw), NOW, 7)).toMatchObject({
      largestLead: { away: 2, home: 2 },
      leadingMs: { away: minutes(2), home: minutes(2) },
      leadChanges: 2,
      ties: 1,
    });
  });

  test('a lead regained after a tie is not a lead change', () => {
    const shots = [shot('home', '19:00', 2, true), shot('away', '18:00', 2, true), shot('home', '17:00', 2, true)];
    expect(gameFlow('mbb', at('16:00', shots), NOW, 5)).toMatchObject({ leadChanges: 0, ties: 1, largestLead: { away: 0, home: 2 } });
  });

  test('the team in front gains time with the running clock', () => {
    const live = { ...at('14:00', seesaw), clock: running(minutes(14)) };
    expect(gameFlow('mbb', live, NOW + 30_000, 7)!.leadingMs).toEqual({ away: minutes(2.5), home: minutes(2) });
  });

  test('marks where each later period began, as a share of the time played', () => {
    expect(gameFlow('mbb', at('14:00', seesaw), NOW, 7)!.periods).toEqual([]);
    expect(gameFlow('mbb', at('15:00', seesaw, 2), NOW, 7)!.periods).toEqual([0.8]);
    expect(gameFlow('wbb', at('5:00', seesaw.map((each) => ({ ...each, remainingMs: each.remainingMs / 2 })), 3), NOW, 7)!.periods).toEqual([0.4, 0.8]);
  });

  test('points by period, with a period still without one', () => {
    const shots = [...seesaw, shot('home', '19:00', 3, true, 2), shot('home', '18:00', 2, false, 2)];
    expect(pointsByPeriod(at('15:00', shots, 3))).toEqual({ away: [6, 0, 0], home: [5, 3, 0] });
  });
});

test('foul trouble is one foul from fouling out', () => {
  expect([3, 4, 5].map((pf) => basketball.inFoulTrouble(StatLine.parse({ pf })))).toEqual([false, true, false]);
});

test('a game stored before on-court players, shots, officials and point sources existed reads as having none', () => {
  const { onCourt: _onCourt, shots: _shots, officials: _officials, pointsFrom: _pointsFrom, ...stored } = BASE;
  expect(GameLive.parse(stored)).toEqual({ ...BASE, onCourt: { away: [], home: [] }, shots: [], officials: [], pointsFrom: { away: null, home: null } });
});
