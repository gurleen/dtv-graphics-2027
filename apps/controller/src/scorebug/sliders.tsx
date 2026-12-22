/**
 * The scorebug's sliders that are not about one player: what holds about each team now, who is on the floor, the two
 * teams compared, and the game-day lines. Every row shows what it would put on air.
 */

import { basketball, type CustomLine, type GameView, sameJson, SIDES, type Side } from '@dtv/domain';
import { entryOf, paramForm, type Registry, type ShowView } from '@dtv/playout';
import { type ReactNode, useState } from 'react';
import { Button, Form, Input, Label, TextField, ToggleButton } from 'react-aria-components';
import { useController } from '../app/context';
import { useShowRow } from '../show/rundown-edits';
import { ChipChoice, StatChips } from './chips';
import { CueRow, direct, useBound } from './cues';
import { Comparison, gameFlowText, infoText, onFloorText, startingFiveText, teamFiveText, type Values } from './slider-text';

const INFO = 'basketball-v2/scorebug-slider';
const TEAM_STATS = 'basketball-v2/scorebug-team-stats';
const GAME_FLOW = 'basketball-v2/scorebug-game-flow';
const ON_FLOOR = 'basketball-v2/scorebug-on-floor';
const TEAM_FIVE = 'basketball-v2/scorebug-team-five';
const STARTING_FIVE = 'basketball-v2/scorebug-starting-five';

interface Tonight {
  readonly view: ShowView;
  readonly game: GameView;
  readonly live: basketball.BasketballLive | null;
}

export function SliderRow(props: {
  readonly tonight: Pick<Tonight, 'view' | 'live'>;
  readonly name: string;
  readonly graphic: string;
  readonly params: Record<string, unknown>;
  readonly text: (values: Values) => ReactNode;
  readonly onRemove?: () => void;
}) {
  const cueRef = direct(props.graphic, props.params);
  const bound = useBound(cueRef, props.tonight.live);
  return <CueRow view={props.tonight.view} name={props.name} cueRef={cueRef} bound={bound} text={props.text} onRemove={props.onRemove} />;
}

const Group = (props: { readonly title: string; readonly children: ReactNode }) => (
  <section className="slider-group" aria-label={props.title}>
    <h3>{props.title}</h3>
    {props.children}
  </section>
);

export function Sliders(tonight: Tonight) {
  const { world } = useController();
  const { game } = tonight;
  const talents = (world?.get('show', game.game.id)?.crew ?? []).slice(0, 3).map((member) => member.talentId);
  return (
    <section className="panel sliders" aria-label="Scorebug sliders">
      <header className="panel-header">
        <h2>Scorebug sliders</h2>
      </header>
      <Group title="Right now">
        {(['insights', 'fouls'] as const).flatMap((kind) =>
          SIDES.map((side) => (
            <SliderRow key={`${side} ${kind}`} tonight={tonight} name={`${game.sides[side].school.shortName} ${kind}`} graphic={INFO} params={{ kind, side }} text={infoText} />
          )),
        )}
      </Group>
      <OnTheFloor {...tonight} />
      <Compared {...tonight} />
      <Group title="Game day">
        <SliderRow tonight={tonight} name="Venue" graphic={INFO} params={{ kind: 'venue' }} text={infoText} />
        <SliderRow tonight={tonight} name="Commentators" graphic={INFO} params={{ kind: 'commentators', talents }} text={infoText} />
        <Reporting {...tonight} />
        <Officials {...tonight} />
        <SliderRow tonight={tonight} name="Next home game" graphic={INFO} params={{ kind: 'nextHomeGame' }} text={infoText} />
        <StartingFives {...tonight} />
        <Custom {...tonight} />
      </Group>
    </section>
  );
}

const FIGURES = Object.fromEntries(Object.entries(basketball.PLAYER_GAME_STATS).map(([id, stat]) => [id, stat.label])) as Record<basketball.PlayerGameStatKey, string>;

/** All ten, or one team's five with their headshots over a figure of the operator's choice. */
function OnTheFloor(tonight: Tonight) {
  const { sides } = tonight.game;
  const [who, setWho] = useState<Side | 'both'>('both');
  const [stat, setStat] = useState<basketball.PlayerGameStatKey>('pts');
  return (
    <Group title="On the floor">
      <ChipChoice label="Whose five" options={{ both: 'Both teams', away: sides.away.brand.abbreviation, home: sides.home.brand.abbreviation }} value={who} onChange={setWho} />
      {who === 'both' ? (
        <SliderRow tonight={tonight} name="Both teams" graphic={ON_FLOOR} params={{}} text={onFloorText} />
      ) : (
        <>
          <ChipChoice label="Figure" options={FIGURES} value={stat} onChange={setStat} />
          <SliderRow tonight={tonight} name={`${sides[who].school.shortName} five`} graphic={TEAM_FIVE} params={{ side: who, stat }} text={teamFiveText} />
        </>
      )}
    </Group>
  );
}

/** Both starting fives, one after the other on Next; the operator picks which team goes first. */
function StartingFives(tonight: Tonight) {
  const { sides } = tonight.game;
  const [first, setFirst] = useState<Side>('away');
  return (
    <>
      <ChipChoice label="Which team first" options={{ away: sides.away.brand.abbreviation, home: sides.home.brand.abbreviation }} value={first} onChange={setFirst} />
      <SliderRow tonight={tonight} name="Starting fives" graphic={STARTING_FIVE} params={{ first }} text={startingFiveText} />
    </>
  );
}

const COMPARISONS = { stats: 'Team stats', periods: 'Periods', leaders: 'Leaders', flow: 'Game flow' } as const;
type Compare = keyof typeof COMPARISONS;

/** The stats a comparison can show, the most it takes and the ones it starts with, as the graphic's own params say. */
function statPicksOf(registry: Registry, kind: Compare) {
  const entry = entryOf(registry, TEAM_STATS);
  const form = entry && paramForm(entry.params);
  const field = form?.kind === 'variants' ? form.variants.find((variant) => variant.value === kind)?.fields.find((each) => each.name === 'stats') : undefined;
  if (field?.node.kind !== 'choices') return null;
  const { options, labels, max } = field.node;
  return { choices: options.map((id) => ({ id, label: labels[id] ?? id })), max: max ?? options.length, start: field.fallback as readonly string[] };
}

function Compared(tonight: Tonight) {
  const { registry } = useController();
  const [kind, setKind] = useState<Compare>('stats');
  const [choosing, setChoosing] = useState(false);
  const [changed, setChanged] = useState<Partial<Record<Compare, readonly string[]>>>({});
  const picks = statPicksOf(registry, kind);
  const stats = changed[kind] ?? picks?.start ?? [];
  const [away, home] = [tonight.game.sides.away.brand.abbreviation, tonight.game.sides.home.brand.abbreviation];
  return (
    <Group title="The teams compared">
      <div className="choice-bar">
        <ChipChoice label="Comparison" options={COMPARISONS} value={kind} onChange={setKind} />
        {picks && (
          <ToggleButton className="button small" aria-label="Choose stats" isSelected={choosing} onChange={setChoosing}>
            Stats {choosing ? '▴' : '▾'}
          </ToggleButton>
        )}
      </div>
      {picks && choosing && <StatChips choices={picks.choices} picked={stats} max={picks.max} onChange={(next) => setChanged({ ...changed, [kind]: next })} />}
      {picks && stats.length === 0 ? (
        <p className="empty">Pick a stat to compare.</p>
      ) : (
        <SliderRow
          tonight={tonight}
          name={COMPARISONS[kind]}
          graphic={kind === 'flow' ? GAME_FLOW : TEAM_STATS}
          params={kind === 'flow' ? {} : { kind, ...(picks && { stats }) }}
          text={kind === 'flow' ? gameFlowText(away, home) : (values) => <Comparison values={values} away={away} home={home} />}
        />
      )}
    </Group>
  );
}

/** Whoever on the crew is talking from the sideline: the one whose role says so, unless the operator picks another. */
function Reporting(tonight: Tonight) {
  const { world } = useController();
  const [picked, setPicked] = useState<string | null>(null);
  const crew = (world?.get('show', tonight.game.game.id)?.crew ?? []).flatMap((member) => {
    const talent = world?.get('talent', member.talentId);
    return talent ? [{ talent, role: member.role ?? talent.role }] : [];
  });
  const reporter = crew.find(({ talent }) => talent.id === picked) ?? crew.find(({ role }) => /sideline|report/i.test(role));
  if (crew.length === 0) return <p className="empty">Add the crew on the Data page to air who is reporting.</p>;
  return (
    <>
      <ChipChoice
        label="Who is reporting"
        options={Object.fromEntries(crew.map(({ talent }) => [talent.id, `${talent.firstName} ${talent.lastName}`]))}
        value={reporter?.talent.id ?? null}
        onChange={setPicked}
      />
      {reporter ? (
        <SliderRow tonight={tonight} name="Reporting" graphic={INFO} params={{ kind: 'reporting', talent: reporter.talent.id }} text={infoText} />
      ) : (
        <p className="empty">Pick who is reporting.</p>
      )}
    </>
  );
}

const OFFICIALS = [0, 1, 2] as const;

/** The three officials: StatCrew's names until an operator saves others, which then stand until handed back. */
function Officials(tonight: Tonight) {
  const row = useShowRow();
  /** The names being typed, or null while nobody is editing them. */
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const typed = row?.show.officials ?? null;
  const fed = tonight.live?.officials ?? [];
  const current = typed ?? fed;
  const names = (draft ?? []).map((name) => name.trim()).filter(Boolean);
  const save = async (officials: string[] | null) => {
    if (!row || saving) return;
    setSaving(true);
    const saved = await row.put('Officials', { officials }, row.revision);
    setSaving(false);
    if (saved) setDraft(null);
  };
  return (
    <>
      <SliderRow tonight={tonight} name="Officials" graphic={INFO} params={{ kind: 'officials' }} text={infoText} />
      {draft ? (
        <Form
          className="officials-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (names.length) void save(names);
          }}
        >
          {OFFICIALS.map((index) => (
            <TextField key={index} className="field" value={draft[index] ?? ''} onChange={(name) => setDraft(OFFICIALS.map((at) => (at === index ? name : (draft[at] ?? ''))))}>
              <Label>Official {index + 1}</Label>
              <Input />
            </TextField>
          ))}
          <div className="officials-actions">
            <Button className="button small" onPress={() => setDraft(null)}>
              Cancel
            </Button>
            <Button type="submit" className="button small primary" isDisabled={!row || names.length === 0} isPending={saving}>
              Save officials
            </Button>
          </div>
        </Form>
      ) : (
        <div className="officials-actions">
          <span className="officials-source">{typed ? 'Typed here' : fed.length ? 'From StatCrew' : 'StatCrew has not sent any'}</span>
          {typed && (
            <Button className="button small" isDisabled={saving} onPress={() => void save(null)}>
              Use StatCrew's
            </Button>
          )}
          <Button className="button small" isDisabled={!row} onPress={() => setDraft(current)}>
            Edit officials
          </Button>
        </div>
      )}
    </>
  );
}

/** The lines typed for this game, saved on its show so every operator has them, and the form that adds one. */
function Custom(tonight: Tonight) {
  const row = useShowRow();
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [saving, setSaving] = useState(false);
  const line: CustomLine = { title: title.trim(), subtitle: subtitle.trim() };
  const lines = row?.show.customLines ?? [];
  const save = async (next: readonly CustomLine[]) => {
    setSaving(true);
    const saved = await row!.put('Custom lines', { customLines: [...next] }, row!.revision);
    setSaving(false);
    return saved;
  };
  const add = async () => {
    if (!row || saving || !line.title || !line.subtitle) return;
    if (!lines.some((each) => sameJson(each, line)) && !(await save([...lines, line]))) return;
    setTitle('');
    setSubtitle('');
  };
  return (
    <>
      <Form
        className="custom-slider"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <TextField className="field" value={title} onChange={setTitle}>
          <Label>Custom title</Label>
          <Input />
        </TextField>
        <TextField className="field" value={subtitle} onChange={setSubtitle}>
          <Label>Custom subtitle</Label>
          <Input />
        </TextField>
        <Button type="submit" className="button" isDisabled={!row || !line.title || !line.subtitle} isPending={saving}>
          Add
        </Button>
      </Form>
      {lines.map((each) => (
        <SliderRow
          key={JSON.stringify(each)}
          tonight={tonight}
          name={`Custom · ${each.title}`}
          graphic={INFO}
          params={{ kind: 'custom', ...each }}
          text={infoText}
          onRemove={() => {
            if (!saving) void save(lines.filter((other) => other !== each));
          }}
        />
      ))}
      {lines.length === 0 && <p className="empty">Add a title and a subtitle to air a custom line. It stays with this game.</p>}
    </>
  );
}
