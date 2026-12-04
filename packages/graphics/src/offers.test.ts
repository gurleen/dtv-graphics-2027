import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { loadLive, loadSnapshot, migrate, openDb, seed } from '@dtv/db';
import { GameId, GraphicId, indexWorld } from '@dtv/domain';
import { bindValues, EMPTY_SHOW, graphicsFor, OperatorId, showContext, viewShow } from '@dtv/playout';
import { demoDual } from '@dtv/wrestling-v2';
import { GRAPHICS } from './index';

const BASKETBALL = GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb');
const DUAL = GameId.parse('2026-27/2026-12-05/lehigh-wr.at.drexel-wr');
const NOW = Date.parse('2026-12-06T01:30:00Z');

const db = openDb(':memory:');
migrate(db, { backupDir: '/dev/null' });
await seed(db, { dir: join(import.meta.dir, '../../../data/seed') });
const world = indexWorld(loadSnapshot(db));
const lives = loadLive(db);
db.sqlite.close();

const seededDual = lives.get(DUAL);
if (seededDual?.sport !== 'wrestling') throw new Error('The seed has no live state for the dual');
const dual = demoDual(seededDual, NOW).between;
const contextOf = (gameId: GameId) => showContext({ world, gameId, live: (game) => (game === DUAL ? dual : lives.get(game)), now: NOW });

const ids = (sport: 'basketball' | 'wrestling') => graphicsFor(GRAPHICS, sport).map((entry) => entry.id);
const NEUTRAL: string[] = Object.values(GRAPHICS).filter((entry) => entry.sport === null).map((entry) => entry.id);

test('a show offers its sport’s graphics and those for any sport', () => {
  expect(NEUTRAL.sort()).toEqual(
    [
      'bars-slate',
      'burning-question',
      'coming-up-next',
      'matchup-locator',
      'matchup-locator-lower-third',
      'staff-lower-third',
      'talent-lower-third-single',
      'talent-lower-third-double',
      'talent-lower-third-triple',
      'team-lower-third',
    ]
      .map((name) => `basketball-v2/${name}`)
      .sort(),
  );
  expect(ids('wrestling').filter((id) => !NEUTRAL.includes(id))).toEqual([
    'wrestling-v2/bout-scorebug',
    'wrestling-v2/score-to-break',
    'wrestling-v2/bout-matchup',
    'wrestling-v2/wrestler-lower-third',
    'wrestling-v2/wrestler-bio',
    'wrestling-v2/bout-pop',
    'wrestling-v2/bout-result',
    'wrestling-v2/probable-lineups',
    'wrestling-v2/dual-scorecard',
    'wrestling-v2/tale-of-the-tape',
    'wrestling-v2/featured-bout',
  ]);
  expect(ids('basketball').filter((id) => !id.startsWith('basketball-v2/'))).toEqual([]);
});

test('every graphic a dual offers binds its demo against the seeded dual', () => {
  const context = contextOf(DUAL);
  const failures = graphicsFor(GRAPHICS, 'wrestling').flatMap((entry) => {
    try {
      bindValues(entry, { graphic: GraphicId.parse(entry.id), params: entry.params.parse(entry.demo), step: 0, overrides: {} }, context);
      return [];
    } catch (error) {
      return [`${entry.id}: ${(error as Error).message}`];
    }
  });
  expect(failures).toEqual([]);
});

test('the free panel holds the active game’s sport’s scorebug and Score to Break', () => {
  const free = (gameId: GameId) =>
    viewShow({ registry: GRAPHICS, state: EMPTY_SHOW, operator: OperatorId.parse('test'), operators: [], revision: world.revision, context: contextOf(gameId) }).free.map(
      (cue) => [cue.graphic, cue.error],
    );
  expect(free(BASKETBALL)).toEqual([
    ['basketball-v2/scorebug', null],
    ['basketball-v2/score-to-break', null],
  ]);
  expect(free(DUAL)).toEqual([
    ['wrestling-v2/bout-scorebug', null],
    ['wrestling-v2/score-to-break', null],
  ]);
});
