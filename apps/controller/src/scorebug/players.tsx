/**
 * The two rosters: a press on a player builds their lower third, their slider and a head to head with the last player
 * picked on the other team. The dot beside each player puts them on the floor for the on-the-floor sliders, unless a
 * stats feed already says who is out there.
 */

import { basketball, type GameView, type Player, type PlayerId, SIDES, type Side, type World } from '@dtv/domain';
import type { ShowView } from '@dtv/playout';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, ToggleButton } from 'react-aria-components';
import { reasonOf, useCommands } from '../app/commands';
import { useController } from '../app/context';
import { useStream } from '../app/streams';
import { ChipChoice, type StatChoice, StatChips } from './chips';
import { CueRow, direct, useBound } from './cues';
import { FIVE, floorText, sameFive, toggled } from './floor';
import { scorerFromLines, scorerFromPlays } from './scorer';
import { Comparison, playerText, type Values } from './slider-text';
import { SliderRow } from './sliders';

const { OPERATOR, PLAYER_GAME_STATS, PLAYER_SEASON_STATS, relevantStats } = basketball;

const LOWER_THIRD = 'basketball-v2/player-lower-third';
const PLAYER_SLIDER = 'basketball-v2/scorebug-player';
const HEAD_TO_HEAD = 'basketball-v2/scorebug-head-to-head';

const LINES = { game: 'Tonight', season: 'Season', bio: 'Bio', none: 'Name only' } as const;
type LineKind = keyof typeof LINES;
const MAX_STATS = 4;

const OTHER = { away: 'home', home: 'away' } as const satisfies Record<Side, Side>;

interface Pick {
  readonly player: PlayerId;
  readonly kind: LineKind;
  readonly stats: readonly string[];
}

const seasonOf = (world: World, player: PlayerId) => {
  const stats = world.get('playerStats', player)?.stats;
  return stats?.sport === 'basketball' ? stats : undefined;
};

/** Tonight's line when it has a stat worth showing, else the season's, with the stats that hold. */
function autoPick(world: World, live: basketball.BasketballLive | null, player: PlayerId, kind?: LineKind): Pick {
  const tonight = live?.players[player];
  const season = seasonOf(world, player);
  const gameStats = tonight ? relevantStats(PLAYER_GAME_STATS, tonight) : [];
  const seasonStats = season ? relevantStats(PLAYER_SEASON_STATS, season) : [];
  const chosen = kind ?? (gameStats.length ? 'game' : seasonStats.length ? 'season' : 'none');
  return { player, kind: chosen, stats: chosen === 'game' ? gameStats : chosen === 'season' ? seasonStats : [] };
}

/** Every stat of the line's catalogue with its value for the player, so a chip always shows its number. */
function statChoices(world: World, live: basketball.BasketballLive | null, pick: Pick): readonly StatChoice[] {
  if (pick.kind === 'game') {
    const line = live?.players[pick.player] ?? basketball.StatLine.parse({});
    return Object.entries(PLAYER_GAME_STATS).map(([id, stat]) => ({ id, label: stat.label, value: stat.value(line), holds: stat.holds(line) }));
  }
  if (pick.kind === 'season') {
    const season = seasonOf(world, pick.player);
    return Object.entries(PLAYER_SEASON_STATS).map(([id, stat]) => ({ id, label: stat.label, value: season ? stat.value(season) : '-', holds: !!season && stat.holds(season) }));
  }
  return [];
}

/** The four stats a head to head compares: the ones picked, then the most important of the rest. */
const duelStats = (pick: Pick) => [...new Set([...pick.stats, ...Object.keys(pick.kind === 'game' ? PLAYER_GAME_STATS : PLAYER_SEASON_STATS)])].slice(0, MAX_STATS);

/** The newest scorer: StatCrew's plays when its feed reads this game, else whoever's points last went up while the page was open. */
function useLatestScorer(game: GameView, live: basketball.BasketballLive | null, world: World): Player | null {
  const { api } = useController();
  const feed = useStream((signal) => api.tools.statcrew.watch(undefined, { signal }), [api]);
  const fromPlays = feed?.game === game.game.id ? scorerFromPlays(feed.events, game, world) : null;
  const previous = useRef<basketball.BasketballLive['players'] | null>(null);
  const [fromLines, setFromLines] = useState<PlayerId | null>(null);
  useEffect(() => {
    if (!live) return;
    const scorer = previous.current && scorerFromLines(previous.current, live.players);
    if (scorer) setFromLines(scorer);
    previous.current = live.players;
  }, [live?.players]);
  return fromPlays ?? (fromLines ? (world.get('player', fromLines) ?? null) : null);
}

interface Tonight {
  readonly view: ShowView;
  readonly live: basketball.BasketballLive | null;
  readonly game: GameView;
  readonly world: World;
}

export function Players(tonight: Tonight) {
  const { live, game, world } = tonight;
  const [pick, setPick] = useState<Pick | null>(null);
  /** The last player picked on each team: the two a head to head compares. */
  const [latest, setLatest] = useState<Readonly<Record<Side, PlayerId | null>>>({ away: null, home: null });
  const scorer = useLatestScorer(game, live, world);
  const choose = (side: Side, player: PlayerId) => {
    setPick(autoPick(world, live, player));
    setLatest({ ...latest, [side]: player });
  };
  const sideOf = (player: Player): Side => (player.teamId === game.sides.away.team.id ? 'away' : 'home');
  const picked = pick && world.get('player', pick.player);
  const scorerPoints = scorer ? (live?.players[scorer.id]?.pts ?? 0) : 0;
  return (
    <section className="panel players" aria-label="Players">
      <header className="panel-header">
        <h2>Players</h2>
        <Button className="button small primary latest-scorer" isDisabled={!scorer} onPress={() => scorer && choose(sideOf(scorer), scorer.id)}>
          {scorer ? `Latest scorer · #${scorer.jersey} ${`${scorer.firstName} ${scorer.lastName}`.trim()} · ${scorerPoints} PTS` : 'Latest scorer · no basket yet'}
        </Button>
      </header>
      <div className="rosters">
        {SIDES.map((side) => (
          <Roster key={side} {...tonight} side={side} selected={pick?.player ?? null} opposing={latest[side]} onPick={(player) => choose(side, player)} />
        ))}
      </div>
      {pick && picked && (
        <div className="line-editor">
          <ChipChoice label="Stat line" options={LINES} value={pick.kind} onChange={(kind) => setPick(autoPick(world, live, pick.player, kind))} />
          {(pick.kind === 'game' || pick.kind === 'season') && (
            <StatChips choices={statChoices(world, live, pick)} picked={pick.stats} max={MAX_STATS} onChange={(stats) => setPick({ ...pick, stats })} />
          )}
          {pick.kind !== 'bio' && <LowerThirdRow {...tonight} pick={pick} />}
          {pick.kind !== 'none' && (
            <SliderRow
              tonight={tonight}
              name="Slider"
              graphic={PLAYER_SLIDER}
              params={{ player: pick.player, line: pick.kind === 'bio' ? { kind: 'bio' } : { kind: pick.kind, stats: pick.stats } }}
              text={playerText}
            />
          )}
          {(pick.kind === 'game' || pick.kind === 'season') && <HeadToHeadRow {...tonight} pick={pick} latest={latest} missing={latest[OTHER[sideOf(picked)]] ? null : OTHER[sideOf(picked)]} />}
        </div>
      )}
    </section>
  );
}

function LowerThirdRow(props: Tonight & { readonly pick: Pick }) {
  const { player, kind, stats } = props.pick;
  const cueRef = direct(LOWER_THIRD, { player, line: kind === 'none' ? { kind } : { kind, stats } });
  const bound = useBound(cueRef, props.live);
  const text = (values: Values) =>
    [`#${String(values.jerseyNumber)} ${`${String(values.firstName)} ${String(values.lastName)}`.trim()}`, [values.statLabel, values.statLine].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
  return <CueRow view={props.view} name="Lower third" cueRef={cueRef} bound={bound} text={text} />;
}

function HeadToHeadRow(props: Tonight & { readonly pick: Pick; readonly latest: Readonly<Record<Side, PlayerId | null>>; readonly missing: Side | null }) {
  const { game, latest, missing, pick } = props;
  if (missing) return <p className="empty">Pick a {game.sides[missing].school.shortName} player too for a head to head.</p>;
  return (
    <SliderRow
      tonight={props}
      name="Head to head"
      graphic={HEAD_TO_HEAD}
      params={{ away: latest.away, home: latest.home, line: { kind: pick.kind, stats: duelStats(pick) } }}
      text={(values) => <Comparison values={values} away={String(values.awayLastName)} home={String(values.homeLastName)} />}
    />
  );
}

/**
 * A side's five as the operator changes them. The picks stay on this page until they make five, so a substitution is
 * never half made on air, and go back to the game's own five whenever that changes.
 */
function useFloor(side: Side, live: basketball.BasketballLive | null) {
  const { api } = useController();
  const { fail } = useCommands();
  const five = live?.onCourt[side] ?? [];
  const [picks, setPicks] = useState<readonly PlayerId[] | null>(null);
  useEffect(() => setPicks(null), [five.join()]);
  const set = async (players: readonly PlayerId[]) => {
    if (sameFive(players, five)) return setPicks(null);
    setPicks(players);
    if (!live || players.length !== FIVE) return;
    try {
      await api.game.apply({ sport: 'basketball', gameId: live.gameId, source: OPERATOR, commands: [{ type: 'onCourt', side, players: [...players] }] });
    } catch (error) {
      fail(`Floor not set: ${reasonOf(error)}`);
      setPicks(null);
    }
  };
  return { players: picks ?? five, pending: picks !== null && picks.length !== FIVE, set };
}

const STAT_COLUMNS = ['pts', 'reb', 'ast', 'pf'] as const;

function Roster(props: Tonight & { readonly side: Side; readonly selected: PlayerId | null; readonly opposing: PlayerId | null; readonly onPick: (player: PlayerId) => void }) {
  const { side, game, world, live } = props;
  const { team, brand, school } = game.sides[side];
  const floor = useFloor(side, live);
  const writer = live?.authority.stats ?? OPERATOR;
  const starters = live?.starters[side] ?? [];
  const players = useMemo(
    () => [...world.roster(team.id, game.season.id)].sort((a, b) => Number(a.jersey) - Number(b.jersey) || a.jersey.localeCompare(b.jersey)),
    [world, team.id, game.season.id],
  );
  return (
    <div className="roster" aria-label={`${school.name} players`}>
      <div className="roster-head">
        <h3>{brand.abbreviation}</h3>
        <span className="floor-text" data-pending={floor.pending || undefined}>
          {floorText(floor.players.length)}
        </span>
        {writer !== OPERATOR ? (
          <span className="tag">{writer}</span>
        ) : floor.pending ? (
          <Button className="button small" onPress={() => void floor.set(live?.onCourt[side] ?? [])}>
            Undo
          </Button>
        ) : (
          starters.length === FIVE &&
          !sameFive(starters, floor.players) && (
            <Button className="button small" onPress={() => void floor.set(starters)}>
              Starters
            </Button>
          )
        )}
      </div>
      <div className="roster-row roster-labels" aria-hidden>
        <span />
        <span className="player-stats">
          {STAT_COLUMNS.map((stat) => (
            <span key={stat}>{stat.toUpperCase()}</span>
          ))}
        </span>
      </div>
      {players.map((player) => {
        const line = live?.players[player.id];
        return (
          <div key={player.id} className="roster-row">
            <ToggleButton
              className="floor-toggle"
              aria-label={`#${player.jersey} ${player.lastName} on the floor`}
              isSelected={floor.players.includes(player.id)}
              isDisabled={!live || writer !== OPERATOR}
              onChange={() => void floor.set(toggled(floor.players, player.id))}
            />
            <Button
              className="roster-player"
              data-selected={props.selected === player.id || undefined}
              data-opposing={(props.opposing === player.id && props.selected !== player.id) || undefined}
              onPress={() => props.onPick(player.id)}
            >
              <span className="jersey">#{player.jersey}</span>
              <span className="player-name">{player.firstName ? `${player.firstName.slice(0, 1)}. ${player.lastName}` : player.lastName}</span>
              <span className="player-stats">{line ? STAT_COLUMNS.map((stat) => <span key={stat}>{line[stat]}</span>) : <span className="no-line">no line</span>}</span>
            </Button>
          </div>
        );
      })}
    </div>
  );
}
