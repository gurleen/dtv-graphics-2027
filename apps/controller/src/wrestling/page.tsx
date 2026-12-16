/**
 * The wrestling console, the Scorebug page for a dual: the lineup in weight order, the bout
 * on the mat, and the rail of monitors with the wrestling graphics as direct cues. Every
 * value shown is derived by a `wrestling.*` read at this page's clock, and every control
 * sends absolute commands, so two operators pressing the same button agree.
 */

import { type GameView, type Player, type PlayerId, type Revision, SIDES, type Side, wrestling } from '@dtv/domain';
import type { CueRef, ShowView } from '@dtv/playout';
import { type CSSProperties, Fragment, useEffect, useRef, useState } from 'react';
import {
  Button, Dialog, DialogTrigger, Input, Label, ListBox, ListBoxItem, Menu, MenuItem, MenuTrigger, Popover, Select, SelectValue, TextField, ToggleButton, ToggleButtonGroup,
} from 'react-aria-components';
import { useController } from '../app/context';
import { describeError } from '../data/editing';
import { manualBatch, manualPut } from '../data/session';
import { type Bound, CueRow, direct, Rail, useBound } from '../scorebug/cues';
import '../scorebug/scorebug.css';
import '../show/show.css';
import { keyOfCall, useCallKeys } from './keys';
import { moving, useApply, useNow, useWrestling } from './live';
import { PopsPanel } from './pops';
import { nextBoutCommands, offMatCommands, onMatCommands, parseBoutClock, parseRank, periodCommands, pickerOrder, scoreCommand } from './rules';
import './wrestling.css';

const {
  airedScore, BAND_COLORS, bandOf, boutElapsedMs, boutOrder, CALLS, callsFor, dualScore, formatBoutClock, heldAt, heldExpiresAt, nextWeight, OPERATOR,
  PERIODS, periodLabel, proposeResult, remainingAt, resultCode, ridingAt, ridingPointAt, teamPoints, WEIGHTS,
} = wrestling;

type Live = wrestling.WrestlingLive;
type Apply = ReturnType<typeof useApply>;

/** What every part of the console reads: the dual, its game, this page's clock and the one way to change it. */
interface Dual {
  readonly live: Live;
  readonly game: GameView;
  readonly now: number;
  readonly apply: Apply;
  readonly abbr: (side: Side) => string;
  readonly wrestler: (id: PlayerId | null) => Player | undefined;
}

const OTHER = { away: 'home', home: 'away' } as const satisfies Record<Side, Side>;
const HOLD_OPTIONS = [3000, 5000, 8000, 10_000] as const;

export function WrestlingConsole(props: { readonly view: ShowView; readonly game: GameView }) {
  const { world } = useController();
  const live = useWrestling(props.game.game.id);
  const now = useNow(moving(live));
  const apply = useApply(props.game.game.id);
  const held = live ? heldAt(live, now) : [];
  useCallKeys(held[0], (command) => void apply('Call', [command]));
  if (!live || !world) return <p className="loading">Waiting for the dual…</p>;
  const dual: Dual = {
    live,
    game: props.game,
    now,
    apply,
    abbr: (side) => props.game.sides[side].brand.abbreviation,
    wrestler: (id) => (id ? world.get('player', id) : undefined),
  };
  const onMat = live.current === null ? null : live.bouts[live.current];
  const sideLabel = (side: Side) => [dual.abbr(side), onMat?.[side] ? lastName(dual.wrestler(onMat[side])) : ''].filter(Boolean).join(' ');
  return (
    <div className="wrestling-page show-portal">
      <div className="lineup-column">
        <Lineup dual={dual} />
        <section className="panel graphics">
          <header className="panel-header">
            <h2>Graphics</h2>
          </header>
          <Cues dual={dual} view={props.view} />
        </section>
      </div>
      <div className="bout-column">
        <BoutPanel dual={dual} held={held} />
        <PopsPanel view={props.view} live={live} sideLabel={sideLabel} />
      </div>
      <Rail view={props.view} />
    </div>
  );
}

const lastName = (player: Player | undefined) => player?.lastName.toUpperCase() ?? 'TBD';

// Lineup

function Lineup({ dual }: { readonly dual: Dual }) {
  const { live, apply, abbr } = dual;
  const [problem, setProblem] = useState<string | null>(null);
  const score = dualScore(live);
  return (
    <section className="panel lineup" aria-label="Lineup">
      <header className="panel-header">
        <h2>
          Lineup <span className="muted">· weight order</span>
        </h2>
        <Select
          className="inline-select"
          selectedKey={live.startWeight}
          onSelectionChange={(key) => key !== null && void apply('Start weight', [{ type: 'startWeight', weight: key as wrestling.Weight }])}
        >
          <Label>Start</Label>
          <Button className="select-button" data-testid="start-weight">
            <SelectValue />
            <span aria-hidden>▾</span>
          </Button>
          <Popover className="popover show-portal">
            <ListBox className="listbox">
              {WEIGHTS.map((weight) => (
                <ListBoxItem key={weight} id={weight} className="option">
                  {weight}
                </ListBoxItem>
              ))}
            </ListBox>
          </Popover>
        </Select>
      </header>
      <div className="lineup-grid">
        <div className="lineup-head">
          <span className="head-weight">
            <span>#</span>
            <span>Wt</span>
          </span>
          <span>{abbr('away')}</span>
          <span>Rk</span>
          <span>{abbr('home')}</span>
          <span>Rk</span>
          <span className="result">Result</span>
        </div>
        {WEIGHTS.map((weight) => (
          <LineupRow key={weight} dual={dual} weight={weight} number={boutOrder(live.startWeight).indexOf(weight) + 1} onProblem={setProblem} />
        ))}
      </div>
      {problem && (
        <p role="alert" className="remove">
          {problem}
        </p>
      )}
      <div className="lineup-foot">
        <span>Dual score</span>
        <b className="mono" data-testid="dual-score">
          {abbr('away')} {score.away} · {abbr('home')} {score.home}
        </b>
        <span className="muted">from the results</span>
      </div>
      <div className="lineup-foot">
        <span>Deductions</span>
        {SIDES.map((side) => (
          <Stepper
            key={side}
            label={`${abbr(side)} team points deducted`}
            prefix={abbr(side)}
            value={live.deductions[side]}
            max={99}
            onChange={(points) => void apply('Deduction', [{ type: 'deduction', side, points }])}
          />
        ))}
        <span className="spacer" />
        <ToggleButtonGroup
          className="segmented"
          aria-label="Dual phase"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[live.phase]}
          onSelectionChange={(keys) => {
            const phase = [...keys][0] as wrestling.Phase | undefined;
            if (phase) void apply('Phase', [{ type: 'phase', phase }]);
          }}
        >
          <ToggleButton id="pregame" className="segment">Pregame</ToggleButton>
          <ToggleButton id="live" className="segment">Live</ToggleButton>
          <ToggleButton id="final" className="segment">Final</ToggleButton>
        </ToggleButtonGroup>
      </div>
    </section>
  );
}

function LineupRow(props: { readonly dual: Dual; readonly weight: wrestling.Weight; readonly number: number; readonly onProblem: (message: string | null) => void }) {
  const { dual, weight } = props;
  const { live, apply, abbr } = dual;
  const bout = live.bouts[weight];
  const onMat = live.current === weight;
  const free = !bout.result && !onMat;
  const putOnMat = () => free && void apply(`Put ${weight} on the mat`, onMatCommands(live, weight));
  return (
    <div
      className="lineup-row"
      data-weight={weight}
      data-current={onMat || undefined}
      data-done={!!bout.result || undefined}
      data-free={free || undefined}
      onClick={(event) => {
        if (!(event.target as Element).closest('button, input, [role="listbox"]')) putOnMat();
      }}
    >
      <Button className="weight-button" isDisabled={!free} aria-label={`Put ${weight} on the mat`} onPress={putOnMat}>
        <span className="ord mono">{props.number}</span>
        <span className="wt mono">{weight}</span>
      </Button>
      {SIDES.map((side) => (
        <Fragment key={side}>
          <WrestlerPicker dual={dual} weight={weight} side={side} />
          <RankInput key={bout[side] ?? 'none'} player={dual.wrestler(bout[side])} label={`${weight} ${abbr(side)} rank`} onProblem={props.onProblem} />
        </Fragment>
      ))}
      <span className="result" title={bout.result ? resultCode(bout.result) : undefined}>
        {bout.result ? `${abbr(bout.result.winner)} +${teamPoints(bout.result)}` : onMat ? 'on the mat' : ''}
      </span>
    </div>
  );
}

const NONE = 'none';

function WrestlerPicker(props: { readonly dual: Dual; readonly weight: wrestling.Weight; readonly side: Side }) {
  const { world } = useController();
  const { dual, weight, side } = props;
  const { team } = dual.game.sides[side];
  const roster = world ? pickerOrder(world.roster(team.id, dual.game.season.id), weight) : [];
  const chosen = dual.live.bouts[weight][side];
  return (
    <Select
      className="picker"
      aria-label={`${weight} ${dual.abbr(side)} wrestler`}
      selectedKey={chosen ?? NONE}
      onSelectionChange={(key) => {
        if (key === null || key === (chosen ?? NONE)) return;
        void dual.apply('Lineup', [{ type: 'lineup', weight, side, player: key === NONE ? null : (key as PlayerId) }]);
      }}
    >
      <Button className="picker-button">
        <SelectValue>{({ selectedText }) => selectedText || '—'}</SelectValue>
      </Button>
      <Popover className="popover show-portal">
        <ListBox className="listbox">
          <ListBoxItem id={NONE} className="option" textValue="">
            No wrestler
          </ListBoxItem>
          {roster.map((player) => (
            <ListBoxItem key={player.id} id={player.id} className="option" textValue={lastName(player)}>
              {player.lastName}, {player.firstName} <span className="muted">{player.weightClass ?? ''}</span>
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}

/**
 * A wrestler's rank, saved through the manual-edit path as the Data page saves a field: on the
 * revision read when typing began, so a stale edit is refused, and the save locks the field
 * against imports. A refusal is said under the lineup.
 */
function RankInput(props: { readonly player: Player | undefined; readonly label: string; readonly onProblem: (message: string | null) => void }) {
  const { api, revision } = useController();
  const { player, onProblem } = props;
  type Draft = { readonly text: string; readonly basis: Revision | null; readonly awaiting: Revision | null } | null;
  const [draft, setDraftState] = useState<Draft>(null);
  // Enter and Escape blur the field in the same event as the last keystroke, before a render: a save reads the newest draft here.
  const latest = useRef<Draft>(null);
  const setDraft = (next: Draft) => {
    latest.current = next;
    setDraftState(next);
  };
  // A saved draft stays until the World has caught up, so the field never flickers back.
  useEffect(() => {
    if (draft?.awaiting != null && revision !== null && revision >= draft.awaiting) setDraft(null);
  }, [revision, draft?.awaiting]);
  const shown = draft?.text ?? (player?.rank ? String(player.rank) : '');
  const who = player ? `${player.firstName} ${player.lastName}` : '';
  const save = async () => {
    const typed = latest.current;
    if (!player || !typed || typed.awaiting !== null) return;
    const rank = parseRank(typed.text);
    if (rank === undefined) {
      onProblem(`${who}'s rank is 1 to 99, or blank for unranked.`);
      setDraft(null);
      return;
    }
    if (rank === player.rank) return setDraft(null);
    try {
      const result = await api.data.apply(manualBatch(typed.basis ?? revision!, manualPut('player', { ...player, rank })));
      setDraft({ ...typed, awaiting: result.revision });
      onProblem(null);
    } catch (error) {
      const { code, message } = describeError(error);
      onProblem(
        code === 'CONFLICT'
          ? `${who}'s rank was not saved: the record changed since you began typing (${message}). It shows the saved rank now; type it again.`
          : `${who}'s rank was not saved: ${message}`,
      );
      setDraft(null);
    }
  };
  return (
    <TextField
      className="rank-field"
      aria-label={props.label}
      value={shown}
      isDisabled={!player}
      onChange={(text) => setDraft({ text: text.replace(/\D/g, '').slice(0, 2), basis: latest.current?.basis ?? revision, awaiting: null })}
      onBlur={() => void save()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        if (event.key === 'Escape') {
          setDraft(null);
          (event.target as HTMLInputElement).blur();
        }
      }}
    >
      <Input inputMode="numeric" />
    </TextField>
  );
}

// The bout on the mat

function BoutPanel({ dual, held }: { readonly dual: Dual; readonly held: readonly wrestling.Held[] }) {
  const { live, apply } = dual;
  if (live.current === null) {
    return (
      <section className="panel bout" aria-label="Bout">
        <header className="panel-header">
          <h2>No bout on the mat</h2>
        </header>
        <p className="empty">Click a row of the lineup to put its bout on the mat.</p>
        <div className="row">
          <Button className="button primary" onPress={() => void apply('Start the dual', onMatCommands(live, live.startWeight))}>
            Put {live.startWeight} on the mat
          </Button>
        </div>
      </section>
    );
  }
  const weight = live.current;
  const bout = live.bouts[weight];
  return (
    <section className="panel bout" aria-label="Bout">
      <header className="panel-header">
        <h2>
          <span className="strong">{weight} lbs</span> · {lastName(dual.wrestler(bout.away))} v {lastName(dual.wrestler(bout.home))}
        </h2>
        <ClockControls dual={dual} />
      </header>
      <StageRow dual={dual} weight={weight} />
      <ScoringRow dual={dual} />
      <div className="sides">
        {SIDES.map((side) => (
          <SideCard key={side} dual={dual} side={side} held={held} />
        ))}
      </div>
      <RidingRow dual={dual} weight={weight} />
      <ResultRow dual={dual} weight={weight} />
    </section>
  );
}

function ClockControls({ dual }: { readonly dual: Dual }) {
  const { live, now, apply } = dual;
  const holder = live.authority.clock;
  const mine = holder === OPERATOR;
  return (
    <div className="row clock-controls">
      {mine ? (
        <Select
          className="inline-select"
          aria-label="Period"
          selectedKey={String(live.period)}
          onSelectionChange={(key) => {
            const period = PERIODS.find((each) => String(each) === key);
            if (period !== undefined && period !== live.period) void apply('Period', periodCommands(period));
          }}
        >
          <Button className="select-button" data-testid="period">
            <SelectValue />
            <span aria-hidden>▾</span>
          </Button>
          <Popover className="popover show-portal">
            <ListBox className="listbox">
              {PERIODS.map((period) => (
                <ListBoxItem key={period} id={String(period)} className="option">
                  {periodLabel(period)}
                </ListBoxItem>
              ))}
            </ListBox>
          </Popover>
        </Select>
      ) : (
        <span className="mono" data-testid="period">{periodLabel(live.period)}</span>
      )}
      <b className="bout-clock mono" data-testid="bout-clock">
        {formatBoutClock(remainingAt(live.clock, now))}
      </b>
      <span className="tag holder" title="Who writes the clock">{holder.toUpperCase()}</span>
      {mine && (
        <>
          <Button className="button small" onPress={() => void apply('Clock', [{ type: 'clock', action: live.clock.running ? 'stop' : 'start' }])}>
            {live.clock.running ? 'Stop' : 'Start'}
          </Button>
          <Button className="button small" isDisabled={live.clock.running} onPress={() => void apply('Clock reset', periodCommands(live.period))}>
            Reset
          </Button>
        </>
      )}
    </div>
  );
}

/** What the bug shows for the bout on the mat. Only the operator moves it out of up next; a result makes it final. */
function StageRow({ dual, weight }: { readonly dual: Dual; readonly weight: wrestling.Weight }) {
  const { live, apply } = dual;
  const bout = live.bouts[weight];
  return (
    <div className="row">
      <span>Scorebug</span>
      <ToggleButtonGroup
        className="segmented"
        aria-label="Scorebug"
        selectionMode="single"
        disallowEmptySelection
        isDisabled={!!bout.result}
        selectedKeys={[bout.started ? 'live' : 'upNext']}
        onSelectionChange={(keys) => {
          const key = [...keys][0];
          if (key) void apply(key === 'live' ? 'Bout live' : 'Up next', [{ type: 'started', started: key === 'live' }]);
        }}
      >
        <ToggleButton id="upNext" className="segment">Up next</ToggleButton>
        <ToggleButton id="live" className="segment">Live</ToggleButton>
      </ToggleButtonGroup>
      {bout.result && <span className="muted">Final once a result is confirmed</span>}
    </div>
  );
}

function ScoringRow({ dual }: { readonly dual: Dual }) {
  const { live, apply } = dual;
  return (
    <div className="row">
      <span>Score updates</span>
      <ToggleButtonGroup
        className="segmented"
        aria-label="Score updates"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[live.scoring.mode]}
        onSelectionChange={(keys) => {
          const mode = [...keys][0] as wrestling.ScoringMode | undefined;
          if (mode) void apply('Scoring mode', [{ type: 'scoringMode', mode }]);
        }}
      >
        <ToggleButton id="direct" className="segment">Direct</ToggleButton>
        <ToggleButton id="call" className="segment">Call</ToggleButton>
      </ToggleButtonGroup>
      <Select
        className="inline-select"
        selectedKey={String(live.scoring.holdMs)}
        isDisabled={live.scoring.mode === 'direct'}
        onSelectionChange={(key) => key !== null && void apply('Hold time', [{ type: 'holdTime', holdMs: Number(key) }])}
      >
        <Label>Hold</Label>
        <Button className="select-button short">
          <SelectValue />
          <span aria-hidden>▾</span>
        </Button>
        <Popover className="popover show-portal">
          <ListBox className="listbox">
            {[...new Set([...HOLD_OPTIONS, live.scoring.holdMs])].sort((a, b) => a - b).map((ms) => (
              <ListBoxItem key={ms} id={String(ms)} className="option">
                {`${ms / 1000} s`}
              </ListBoxItem>
            ))}
          </ListBox>
        </Popover>
      </Select>
      <span className="spacer" />
      <Button className="button" onPress={() => void apply('Swap bands', [{ type: 'redSide', side: OTHER[live.redSide] }])}>
        ⇄ Swap bands
      </Button>
    </div>
  );
}

function SideCard(props: { readonly dual: Dual; readonly side: Side; readonly held: readonly wrestling.Held[] }) {
  const { dual, side } = props;
  const { live, now, apply, abbr } = dual;
  const weight = live.current!;
  const bout = live.bouts[weight];
  const band = bandOf(live, side);
  const player = dual.wrestler(bout[side]);
  const aired = airedScore(live, weight, now)[side];
  const board = bout.score[side];
  const byHand = live.authority.score === OPERATOR;
  const score = (delta: number) => {
    const command = scoreCommand(live, side, delta);
    if (command) void apply('Score', [command]);
  };
  return (
    <div className="side-card" data-side={side} data-band={band} style={{ '--band': BAND_COLORS[band] } as CSSProperties}>
      <div className="who">
        <span className="tag band">{band.toUpperCase()}</span>
        <span>
          {abbr(side)} · {player?.rank ? `#${player.rank} ` : ''}
          {lastName(player)}
        </span>
      </div>
      <div className="num">
        <b className="mono" data-testid={`aired-${side}`}>
          {aired}
        </b>
        <span className="muted">
          on air{aired !== board && <span data-testid={`board-${side}`}> · scoreboard {board}</span>}
        </span>
      </div>
      {props.held
        .filter((each) => each.side === side)
        .map((each) => (
          <HeldCard key={each.at} dual={dual} held={each} first={each === props.held[0]} />
        ))}
      <div className="row">
        <span className="muted">Stall warnings</span>
        <Stepper label={`${abbr(side)} stall warnings`} value={bout.stalls[side]} max={5} pips onChange={(count) => void apply('Stall warning', [{ type: 'stalls', side, count }])} />
      </div>
      {byHand && !bout.result && (
        <div className="row score-buttons" aria-label={`Score ${abbr(side)} by hand`} role="group">
          {[1, 2, 3, 4].map((points) => (
            <Button key={points} className="button small" onPress={() => score(points)}>
              +{points}
            </Button>
          ))}
          <Button className="button small" isDisabled={board === 0} onPress={() => score(-1)}>
            −1
          </Button>
        </div>
      )}
    </div>
  );
}

/** One held change: what it can be called, its key while it is the oldest, and the time left before it airs anyway. */
function HeldCard(props: { readonly dual: Dual; readonly held: wrestling.Held; readonly first: boolean }) {
  const { dual, held, first } = props;
  const { live, now, apply } = dual;
  const left = Math.max(0, heldExpiresAt(live, held) - now);
  const release = (call: wrestling.Call | null) => void apply('Call', [{ type: 'release', side: held.side, at: held.at, call }]);
  return (
    <div className="held-card" data-first={first || undefined}>
      <div className="held-head">
        <span>
          <b>+{held.points}</b> held
        </span>
        <span className="muted">airs without a call in {Math.ceil(left / 1000)} s</span>
      </div>
      <span className="hold-bar" aria-hidden>
        <i style={{ width: `${(left / live.scoring.holdMs) * 100}%` }} />
      </span>
      <div className="row">
        {callsFor(held.points).map((call) => (
          <Button key={call} className="button small primary" onPress={() => release(call)}>
            {CALLS[call].label}
            {first && <kbd>{keyOfCall(call)}</kbd>}
          </Button>
        ))}
        <Button className="button small" onPress={() => release(null)}>
          No call{first && <kbd>{keyOfCall(null)}</kbd>}
        </Button>
      </div>
    </div>
  );
}

function RidingRow({ dual, weight }: { readonly dual: Dual; readonly weight: wrestling.Weight }) {
  const { live, now, apply, abbr } = dual;
  const { leader, ms } = ridingAt(live, weight, now);
  const point = ridingPointAt(live, weight, now);
  const holder = live.authority.riding;
  const top = live.bouts[weight].riding.top;
  return (
    <div className="row rule">
      <span>Riding time</span>
      <b className="mono" data-testid="riding">
        {formatBoutClock(ms)}
        {leader && ` ${abbr(leader)}`}
      </b>
      {point && <span className="tag point">+1 {abbr(point)}</span>}
      <span className="tag holder">{holder.toUpperCase()}</span>
      <span className="spacer" />
      <ToggleButtonGroup
        className="segmented"
        aria-label="Who is on top"
        selectionMode="single"
        disallowEmptySelection
        isDisabled={holder !== OPERATOR || !!live.bouts[weight].result}
        selectedKeys={[top ?? 'neutral']}
        onSelectionChange={(keys) => {
          const key = [...keys][0];
          if (key) void apply('Riding', [{ type: 'top', side: key === 'neutral' ? null : (key as Side) }]);
        }}
      >
        <ToggleButton id="away" className="segment">{abbr('away')} on top</ToggleButton>
        <ToggleButton id="neutral" className="segment">Neutral</ToggleButton>
        <ToggleButton id="home" className="segment">{abbr('home')} on top</ToggleButton>
      </ToggleButtonGroup>
    </div>
  );
}

function ResultRow({ dual, weight }: { readonly dual: Dual; readonly weight: wrestling.Weight }) {
  const { live, now, apply, abbr } = dual;
  const { result } = live.bouts[weight];
  const confirm = (chosen: wrestling.Result, what: string) => void apply(what, [{ type: 'result', weight, result: chosen }]);
  if (result) {
    const next = nextWeight(live);
    return (
      <div className="row rule result-row">
        <span>Result</span>
        <b data-testid="result">
          {abbr(result.winner)} · {resultCode(result)} · +{teamPoints(result)}
        </b>
        <span className="spacer" />
        <Button className="button" onPress={() => void apply('Undo result', [{ type: 'result', weight, result: null }])}>
          Undo
        </Button>
        {next ? (
          <Button className="button primary" onPress={() => void apply('Next bout', nextBoutCommands(live))}>
            Next bout · {next} ›
          </Button>
        ) : live.phase === 'final' ? (
          <span className="muted">Dual over</span>
        ) : (
          <Button className="button primary" onPress={() => void apply('Final', [{ type: 'phase', phase: 'final' }])}>
            End the dual
          </Button>
        )}
      </div>
    );
  }
  const proposal = proposeResult(live, weight, now);
  return (
    <div className="row rule result-row">
      <span>Result</span>
      {proposal ? (
        <Button className="button primary" onPress={() => confirm(proposal, 'Confirm result')}>
          Confirm {resultCode(proposal)} · {abbr(proposal.winner)} +{teamPoints(proposal)}
        </Button>
      ) : (
        <span className="muted">Level on air. Nothing to confirm.</span>
      )}
      {SIDES.map((side) => (
        <FallButton key={side} dual={dual} side={side} onConfirm={(atMs) => confirm({ type: 'fall', winner: side, atMs }, 'Fall')} />
      ))}
      <MenuTrigger>
        <Button className="button">Forfeit, default, DQ…</Button>
        <Popover className="popover show-portal">
          <Menu
            className="listbox"
            onAction={(key) => {
              const [type, side] = String(key).split(':') as ['forfeit' | 'default' | 'disqualification', Side];
              confirm({ type, winner: side }, 'Result');
            }}
          >
            {(['forfeit', 'default', 'disqualification'] as const).flatMap((type) =>
              SIDES.map((side) => (
                <MenuItem key={`${type}:${side}`} id={`${type}:${side}`} className="option">
                  {{ forfeit: 'Forfeit', default: 'Injury default', disqualification: 'Disqualification' }[type]} · {abbr(side)} wins
                </MenuItem>
              )),
            )}
          </Menu>
        </Popover>
      </MenuTrigger>
      <span className="spacer" />
      <Button className="button" onPress={() => void apply(`Take ${weight} off the mat`, offMatCommands(live))}>
        Off the mat
      </Button>
    </div>
  );
}

/** A fall for one side, at the match time wrestled so far unless the operator types another. */
function FallButton(props: { readonly dual: Dual; readonly side: Side; readonly onConfirm: (atMs: number) => void }) {
  const { dual, side } = props;
  return (
    <DialogTrigger>
      <Button className="button">Fall · {dual.abbr(side)}</Button>
      <Popover className="popover show-portal">
        <Dialog className="fall-dialog" aria-label={`Fall for ${dual.abbr(side)}`}>
          {({ close }) => <FallForm initial={formatBoutClock(boutElapsedMs(dual.live, dual.now))} onConfirm={(atMs) => (props.onConfirm(atMs), close())} />}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

function FallForm(props: { readonly initial: string; readonly onConfirm: (atMs: number) => void }) {
  const [text, setText] = useState(props.initial);
  const atMs = parseBoutClock(text);
  return (
    <form
      className="row"
      onSubmit={(event) => {
        event.preventDefault();
        if (atMs !== null) props.onConfirm(atMs);
      }}
    >
      <TextField className="field time-field" value={text} onChange={setText} autoFocus>
        <Label>Match time</Label>
        <Input />
      </TextField>
      <Button type="submit" className="button primary" isDisabled={atMs === null}>
        Confirm fall
      </Button>
    </form>
  );
}

/** A count with − and +, kept between 0 and `max`; `pips` draws it as dots. */
function Stepper(props: {
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly prefix?: string;
  readonly pips?: boolean;
  readonly onChange: (value: number) => void;
}) {
  const { value } = props;
  return (
    <span className="stepper" role="group" aria-label={props.label}>
      {props.prefix && <span>{props.prefix}</span>}
      {props.pips ? (
        <span className="pips" aria-label={`${value}`}>
          {Array.from({ length: Math.max(2, value) }, (_, index) => (
            <i key={index} data-on={index < value || undefined} />
          ))}
        </span>
      ) : (
        <span className="mono">{value}</span>
      )}
      <Button className="button small" aria-label={`${props.label}, one fewer`} isDisabled={value === 0} onPress={() => props.onChange(value - 1)}>
        −
      </Button>
      <Button className="button small" aria-label={`${props.label}, one more`} isDisabled={value >= props.max} onPress={() => props.onChange(value + 1)}>
        +
      </Button>
    </span>
  );
}

// The rail's cues, with the ids and params of the wrestling-v2 registry entries.

const SCOREBUG: CueRef = { kind: 'free', graphic: 'wrestling-v2/bout-scorebug' } as CueRef;
const MATCHUP = 'wrestling-v2/bout-matchup';
const WRESTLER = 'wrestling-v2/wrestler-lower-third';
const RESULT = 'wrestling-v2/bout-result';
const LINEUPS = 'wrestling-v2/probable-lineups';
const SCORECARD = 'wrestling-v2/dual-scorecard';

/** The bound values a cue row shows, joined in order and skipping the empty ones. */
const joined =
  (...parts: readonly (string | ((values: Readonly<Record<string, unknown>>) => string))[]) =>
  (values: Readonly<Record<string, unknown>>) =>
    parts
      .map((part) => (typeof part === 'function' ? part(values) : String(values[part] ?? '')))
      .filter((text) => text.trim())
      .join(' · ');

function Cues({ dual, view }: { readonly dual: Dual; readonly view: ShowView }) {
  const { live } = dual;
  const bout = live.current === null ? null : live.bouts[live.current];
  return (
    <div className="rail-cues" aria-label="Wrestling graphics" role="region">
      <WrestlingCue dual={dual} view={view} name="Bout scorebug" layer="bug" cueRef={SCOREBUG} text={joined('label', (v) => `${v.awayName} ${v.awayScore}-${v.homeScore} ${v.homeName}`)} />
      <WrestlingCue dual={dual} view={view} name="Bout matchup" cueRef={direct(MATCHUP, { weight: 'current' })} text={joined('title', 'weightClass', (v) => `${v.awayLastName} v ${v.homeLastName}`)} />
      {SIDES.map((side) =>
        bout?.[side] ? (
          <WrestlingCue
            key={side}
            dual={dual}
            view={view}
            name={`Wrestler · ${lastName(dual.wrestler(bout[side]))}`}
            cueRef={direct(WRESTLER, { player: bout[side] })}
            text={joined((v) => `${v.firstName} ${v.lastName}`, 'weightClass', (v) => `${v.statLabel ?? ''} ${v.statLine ?? ''}`)}
          />
        ) : null,
      )}
      <WrestlingCue dual={dual} view={view} name="Bout result" cueRef={direct(RESULT, { weight: 'current' })} text={joined((v) => `${v.firstName} ${v.lastName}`, (v) => `${v.resultType} ${v.resultDetail}`, 'teamPoints')} />
      <WrestlingCue dual={dual} view={view} name="Probable lineups" layer="card" cueRef={direct(LINEUPS, {})} text={joined('title', (v) => `${v.awaySchool} v ${v.homeSchool}`)} />
      <WrestlingCue dual={dual} view={view} name="Dual scorecard" layer="card" cueRef={direct(SCORECARD, {})} text={joined('title', (v) => `${v.awayScore}-${v.homeScore}`)} />
    </div>
  );
}

function WrestlingCue(props: {
  readonly dual: Dual;
  readonly view: ShowView;
  readonly name: string;
  readonly cueRef: CueRef;
  readonly text: (values: Readonly<Record<string, unknown>>) => string;
  readonly layer?: 'bug' | 'lower' | 'card';
}) {
  const bound: Bound = useBound(props.cueRef, props.dual.live);
  return <CueRow view={props.view} name={props.name} cueRef={props.cueRef} bound={bound} text={props.text} layer={props.layer} />;
}
