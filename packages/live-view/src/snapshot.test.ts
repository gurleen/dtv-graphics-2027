import { expect, test } from 'bun:test';
import type { StatcrewPlay } from '@dtv/api';
import { basketball, emptySnapshot, GameId, indexWorld, initialLive, parseEntity, resolveGame, type World } from '@dtv/domain';
import { Snapshot } from '../scripts/receiver';
import { buildSnapshot, isBasketballView } from './snapshot';

const NOW = 1_800_000_000_000;
const GAME = GameId.parse('2026-27/2026-11-08/lasalle-wbb.at.drexel-wbb');

/** Drexel has everything the data can hold; La Salle only what it must. */
function worldWith(edit: { readonly headshot?: string; readonly logo?: string; readonly sourceKey?: string } = {}): World {
  const snapshot = emptySnapshot();
  const player = (team: string, slug: string, fields: object) =>
    parseEntity('player', { id: `${team}@2026-27/${slug}`, teamId: team, seasonId: '2026-27', firstName: '', lastName: slug, jersey: '1', ...fields });
  return indexWorld({
    ...snapshot,
    entities: {
      ...snapshot.entities,
      conference: [parseEntity('conference', { id: 'caa', name: 'Coastal Athletic Association', shortName: 'CAA' })],
      season: [parseEntity('season', { id: '2026-27', name: '2026-27' })],
      venue: [parseEntity('venue', { id: 'dac', name: 'Daskalakis Athletic Center', city: 'Philadelphia', state: 'PA' })],
      school: [
        parseEntity('school', {
          id: 'drexel', name: 'Drexel', shortName: 'Drexel', mascot: 'Dragons', abbreviation: 'DREX', primaryColor: '#07294d', secondaryColor: '#ffc600',
          logo: 'https://images.dragonstv.io/drexel.png', espnId: '2182',
        }),
        parseEntity('school', {
          id: 'lasalle', name: 'La Salle University', shortName: 'La Salle', mascot: 'Explorers', abbreviation: 'LAS', primaryColor: '#00205b', secondaryColor: '#ffcd00',
          logo: edit.logo ?? null,
        }),
      ],
      team: [
        parseEntity('team', { id: 'drexel-wbb', schoolId: 'drexel', program: 'wbb', branding: { abbreviation: 'DU', primaryColor: '#111111' } }),
        parseEntity('team', { id: 'lasalle-wbb', schoolId: 'lasalle', program: 'wbb' }),
      ],
      teamSeason: [
        parseEntity('teamSeason', {
          id: 'drexel-wbb@2026-27', teamId: 'drexel-wbb', seasonId: '2026-27', conferenceId: 'caa', overall: { wins: 9, losses: 2 },
          conference: { wins: 6, losses: 3 }, streak: 'W3', rank: 2, nationalRank: 25,
        }),
      ],
      player: [
        player('drexel-wbb', 'reed', {
          firstName: 'Jo', lastName: 'Reed', jersey: '00', position: 'G/F', classYear: 'JR', redshirt: true, hometown: 'Philadelphia, Pa.',
          headshot: edit.headshot ?? null, sourceKey: edit.sourceKey ?? null,
        }),
        player('drexel-wbb', 'bench', { jersey: '12' }),
        player('lasalle-wbb', 'smith', {}),
      ],
      game: [
        parseEntity('game', {
          id: GAME, seasonId: '2026-27', program: 'wbb', awayTeamId: 'lasalle-wbb', homeTeamId: 'drexel-wbb', venueId: 'dac',
          startsAt: '2026-11-08T19:00:00-05:00', conferenceGame: true, title: 'CAA opener',
        }),
      ],
    },
  });
}

const REED = 'drexel-wbb@2026-27/reed' as keyof basketball.BasketballLive['players'];
const LIVE = initialLive(GAME, 'wbb') as basketball.BasketballLive;
const NO_FEED = { game: null, events: [] };
const PLAY: StatcrewPlay = { period: 1, time: '09:40', side: null, team: '', uni: 'TM', name: 'TEAM', action: 'TIMEOUT', type: 'MEDIA', score: null };
const line = (fields: Partial<basketball.StatLine>) => basketball.StatLine.parse(fields);

/** Every snapshot these tests build also has to pass the receiver's schema, with nothing it would drop. */
function build({ world = worldWith(), live = LIVE, statcrew = NO_FEED as Parameters<typeof buildSnapshot>[3] } = {}) {
  const view = resolveGame(world, GAME)!;
  if (!isBasketballView(view)) throw new Error('not basketball');
  const { awayTeamId, homeTeamId, seasonId } = view.game;
  const snapshot = buildSnapshot(view, { away: world.roster(awayTeamId, seasonId), home: world.roster(homeTeamId, seasonId) }, live, statcrew, NOW);
  expect(Snapshot.parse(snapshot) as unknown).toEqual(snapshot);
  return snapshot;
}

test('the game, each team and each player carry the fields the page reads', () => {
  const snapshot = build({ world: worldWith({ sourceKey: 'espn:4433', headshot: 'https://a.espncdn.com/4433.png' }) });
  expect(snapshot).toMatchObject({ version: 1, sentAt: NOW });
  expect(snapshot.game).toEqual({
    id: GAME, program: 'wbb', season: '2026-27', startsAt: '2026-11-08T19:00:00-05:00', title: 'CAA opener', conferenceGame: true,
    venue: { name: 'Daskalakis Athletic Center', city: 'Philadelphia', state: 'PA' }, espnId: null,
  });
  const { players, ...drexel } = snapshot.teams.home;
  expect(drexel).toEqual({
    id: 'drexel-wbb', espnId: '2182', name: 'Drexel', shortName: 'Drexel', mascot: 'Dragons', abbreviation: 'DU', primaryColor: '#111111', secondaryColor: '#ffc600',
    logo: 'https://images.dragonstv.io/drexel.png', overall: { wins: 9, losses: 2 }, conference: { wins: 6, losses: 3 }, conferenceName: 'CAA',
    streak: 'W3', conferenceRank: 2, nationalRank: 25,
  });
  expect(players[0]).toEqual({
    id: REED, espnId: '4433', firstName: 'Jo', lastName: 'Reed', jersey: '00', position: 'G/F', classYear: 'JR', redshirt: true,
    hometown: 'Philadelphia, Pa.', headshot: 'https://a.espncdn.com/4433.png',
  });
});

test('a team with no season row, ESPN id or logo reads null for each', () => {
  expect(build().teams.away).toMatchObject({
    espnId: null, logo: null, overall: null, conference: null, conferenceName: null, streak: null, conferenceRank: null, nationalRank: null,
  });
});

test('only an espn: source key gives a player an ESPN id', () => {
  const espnId = (sourceKey?: string) => build({ world: worldWith({ sourceKey }) }).teams.home.players[0]!.espnId;
  expect([espnId('espn:4433'), espnId('ncaa:4433'), espnId('https://x.com/espn:1'), espnId()]).toEqual(['4433', null, null, null]);
});

test('a headshot or logo the show server serves itself is null, and an absolute URL stays', () => {
  const urls = (url: string) => {
    const { teams } = build({ world: worldWith({ headshot: url, logo: url }) });
    return [teams.home.players[0]!.headshot, teams.away.logo];
  };
  expect(urls('/headshots/2182/wbb/00.png')).toEqual([null, null]);
  expect(urls('https://x.com/a.png')).toEqual(['https://x.com/a.png', 'https://x.com/a.png']);
  expect(urls('http://x.com/a.png')).toEqual(['http://x.com/a.png', 'http://x.com/a.png']);
});

test('the live state goes as the server holds it: running clocks, lines, starters and shots', () => {
  const live: basketball.BasketballLive = {
    ...LIVE,
    phase: 'live', period: 5, possession: 'away',
    clock: { running: true, remainingMs: 61_234, since: NOW - 5_000 },
    shotClock: { running: true, remainingMs: 14_000, since: NOW - 5_000 },
    score: { away: 61, home: 70 }, timeouts: { away: 1, home: 0 }, bonus: { away: true, home: false },
    starters: { away: [], home: [REED] } as basketball.BasketballLive['starters'],
    team: { away: line({ pts: 61 }), home: line({ pts: 70, reb: 30 }) },
    players: { [REED]: line({ pts: 21, pf: 4 }) },
    shots: [{ period: 1, remainingMs: 580_000, side: 'home', value: 3, made: true }],
  };
  const { sport, gameId, authority, overridden, onCourt, pointsFrom, officials, ...sent } = live;
  expect(build({ live }).live as unknown).toEqual(sent);
});

test('a game before tip-off, with a blank shot clock, still validates', () => {
  expect(build({ live: { ...LIVE, shotClock: null } }).live).toMatchObject({ phase: 'pregame', shotClock: null, players: {}, shots: [] });
});

test('a roster player with no line is listed, and a line or start whose player left the roster is not sent', () => {
  const gone = 'drexel-wbb@2026-27/gone' as typeof REED;
  const live = { ...LIVE, starters: { away: [], home: [REED, gone] } as basketball.BasketballLive['starters'], players: { [REED]: line({ pts: 2 }), [gone]: line({ pts: 9 }) } };
  const snapshot = build({ live });
  expect(snapshot.teams.home.players.map((player) => player.id)).toEqual([REED, 'drexel-wbb@2026-27/bench']);
  expect(Object.keys(snapshot.live.players)).toEqual([REED]);
  expect(snapshot.live.starters.home).toEqual([REED]);
});

test('plays come only from a StatCrew feed on the same game', () => {
  const scored: StatcrewPlay = { ...PLAY, side: 'home', uni: '00', action: 'GOOD', type: '3PTR', score: { away: 0, home: 3 } };
  expect(build({ statcrew: { game: GAME, events: [PLAY, scored] } }).plays).toEqual([PLAY, scored]);
  expect(build({ statcrew: { game: GameId.parse('2026-27/2026-11-09/other'), events: [PLAY] } }).plays).toEqual([]);
  expect(build().plays).toEqual([]);
});
