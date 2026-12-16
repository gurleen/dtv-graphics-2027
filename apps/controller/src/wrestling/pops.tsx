/**
 * The bug pops panel under the bout: pick a side, pick a pop, and the cue row shows exactly what it will say before
 * Preview or Air. The challenge calls and rulings come from the pop's own params schema, so the list here never
 * drifts from the graphic.
 */

import { SIDES, type Side, type wrestling } from '@dtv/domain';
import { entryOf, type FormNode, paramForm, type ShowView } from '@dtv/playout';
import { useMemo, useState } from 'react';
import { Input, Label, ListBox, ListBoxItem, Popover, Select, SelectValue, Button, TextField, ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { useController } from '../app/context';
import { CueRow, direct, useBound } from '../scorebug/cues';

const POP = 'wrestling-v2/bout-pop';

/** Each pop the panel offers, in the order an operator reaches for them, and whether it is about one side. */
const KINDS = [
  { id: 'wrestler', label: 'Wrestler', side: true },
  { id: 'hometown', label: 'Hometown', side: true },
  { id: 'rankedMatchup', label: 'Ranked matchup', side: false },
  { id: 'onDeck', label: 'On deck', side: false },
  { id: 'dualMath', label: 'Dual math', side: true },
  { id: 'ridingTime', label: 'Riding time', side: false },
  { id: 'stalling', label: 'Stalling', side: true },
  { id: 'injury', label: 'Injury time', side: true },
  { id: 'blood', label: 'Blood time', side: true },
  { id: 'recovery', label: 'Recovery time', side: true },
  { id: 'challenge', label: 'Challenge', side: true },
  { id: 'custom', label: 'Custom', side: true },
] as const;
type Kind = (typeof KINDS)[number]['id'];

type Choice = Extract<FormNode, { kind: 'choice' }>;

/** One choice field of one variant of the pop's params, read from its schema. */
function useChoice(variant: string, field: string): Choice {
  const { registry } = useController();
  return useMemo(() => {
    const entry = entryOf(registry, POP);
    const form = entry ? paramForm(entry.params) : null;
    const found = form?.kind === 'variants' ? form.variants.find((each) => each.value === variant)?.fields.find((each) => each.name === field)?.node : undefined;
    return found?.kind === 'choice' ? found : { kind: 'choice', options: [], labels: {} };
  }, [registry, variant, field]);
}

const text = (values: Readonly<Record<string, unknown>>) =>
  [values.kicker, values.title, values.tag, values.detail].map((part) => String(part ?? '').trim()).filter(Boolean).join(' · ');

export function PopsPanel(props: {
  readonly view: ShowView;
  readonly live: wrestling.WrestlingLive;
  /** `LEH KESSLER`: the team and, with a bout on the mat, its wrestler. */
  readonly sideLabel: (side: Side) => string;
}) {
  const calls = useChoice('challenge', 'call');
  const rulings = useChoice('challenge', 'ruling');
  const [kind, setKind] = useState<Kind>('wrestler');
  const [side, setSide] = useState<Side | 'none'>('away');
  const [call, setCall] = useState<string>('takedown');
  const [ruling, setRuling] = useState<string>('pending');
  const [challengeText, setChallengeText] = useState('');
  const [custom, setCustom] = useState({ kicker: '', title: '', detail: '' });

  const withSide = KINDS.find((each) => each.id === kind)!.side;
  const chosen: Side = side === 'none' ? 'away' : side;
  const params = ((): Record<string, unknown> => {
    switch (kind) {
      case 'wrestler':
      case 'hometown':
        return { kind, side: chosen, weight: 'current' };
      case 'rankedMatchup':
        return { kind, weight: 'current' };
      case 'onDeck':
      case 'ridingTime':
        return { kind };
      case 'dualMath':
      case 'stalling':
        return { kind, side: chosen };
      case 'injury':
      case 'blood':
      case 'recovery':
        return { kind: 'timeout', side: chosen, timeout: kind };
      case 'challenge':
        return { kind, side: chosen, call, ruling, text: call === 'custom' ? challengeText : '' };
      case 'custom':
        return { kind, ...(side === 'none' ? {} : { side }), ...custom };
    }
  })();
  const cueRef = direct(POP, params);
  const bound = useBound(cueRef, props.live);
  const label = KINDS.find((each) => each.id === kind)!.label;

  return (
    <section className="panel pops" aria-label="Bug pops">
      <header className="panel-header">
        <h2>Bug pops</h2>
        <ToggleButtonGroup
          className="segmented"
          aria-label="Pop side"
          selectionMode="single"
          disallowEmptySelection
          isDisabled={!withSide}
          selectedKeys={[kind !== 'custom' && side === 'none' ? 'away' : side]}
          onSelectionChange={(keys) => {
            const key = [...keys][0] as Side | 'none' | undefined;
            if (key) setSide(key);
          }}
        >
          {SIDES.map((each) => (
            <ToggleButton key={each} id={each} className="segment">
              {props.sideLabel(each)}
            </ToggleButton>
          ))}
          {kind === 'custom' && (
            <ToggleButton id="none" className="segment">
              Neither
            </ToggleButton>
          )}
        </ToggleButtonGroup>
      </header>
      <ToggleButtonGroup
        className="pop-kinds"
        aria-label="Pop"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[kind]}
        onSelectionChange={(keys) => {
          const key = [...keys][0] as Kind | undefined;
          if (!key) return;
          setKind(key);
          if (key !== 'custom' && side === 'none') setSide('away');
        }}
      >
        {KINDS.map((each) => (
          <ToggleButton key={each.id} id={each.id} className="pop-kind">
            {each.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {kind === 'challenge' && (
        <div className="row pop-fields">
          <Select className="inline-select" aria-label="Challenged call" selectedKey={call} onSelectionChange={(key) => key !== null && setCall(String(key))}>
            <Button className="select-button">
              <SelectValue />
              <span aria-hidden>▾</span>
            </Button>
            <Popover className="popover show-portal">
              <ListBox className="listbox">
                {calls.options.map((option) => (
                  <ListBoxItem key={option} id={option} className="option">
                    {calls.labels[option] ?? option}
                  </ListBoxItem>
                ))}
              </ListBox>
            </Popover>
          </Select>
          <ToggleButtonGroup
            className="segmented"
            aria-label="Ruling"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[ruling]}
            onSelectionChange={(keys) => {
              const key = [...keys][0];
              if (key) setRuling(String(key));
            }}
          >
            {rulings.options.map((option) => (
              <ToggleButton key={option} id={option} className="segment">
                {rulings.labels[option] ?? option}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {call === 'custom' && (
            <TextField className="field pop-text" aria-label="Challenge text" value={challengeText} onChange={setChallengeText}>
              <Input placeholder="What the coach is challenging" />
            </TextField>
          )}
        </div>
      )}
      {kind === 'custom' && (
        <div className="pop-custom">
          {(['kicker', 'title', 'detail'] as const).map((field) => (
            <TextField key={field} className="field" value={custom[field]} onChange={(value) => setCustom({ ...custom, [field]: value })}>
              <Label>{{ kicker: 'Kicker', title: 'Title', detail: 'Detail' }[field]}</Label>
              <Input />
            </TextField>
          ))}
        </div>
      )}
      <CueRow view={props.view} name={`Pop · ${label}`} cueRef={cueRef} bound={bound} text={text} />
    </section>
  );
}
