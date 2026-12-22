/** Choices as chips: pick one, or pick stats in the order they go on air. */

import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';

export function ChipChoice<K extends string>(props: { readonly label: string; readonly options: Readonly<Record<K, string>>; readonly value: K | null; readonly onChange: (value: K) => void }) {
  return (
    <ToggleButtonGroup
      className="chips"
      aria-label={props.label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={props.value === null ? [] : [props.value]}
      onSelectionChange={(keys) => {
        const [key] = [...keys];
        if (key !== undefined) props.onChange(key as K);
      }}
    >
      {Object.entries<string>(props.options).map(([id, label]) => (
        <ToggleButton key={id} id={id} className="chip-toggle">
          {label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

export interface StatChoice {
  readonly id: string;
  readonly label: string;
  /** What the stat reads now, so a chip shows its number before it is picked. */
  readonly value?: string;
  /** Whether the value is worth showing; a chip whose value is not is dimmed. */
  readonly holds?: boolean;
}

export function StatChips(props: { readonly choices: readonly StatChoice[]; readonly picked: readonly string[]; readonly max: number; readonly onChange: (picked: readonly string[]) => void }) {
  const { choices, picked, max, onChange } = props;
  return (
    <ToggleButtonGroup
      className="chips stat-chips"
      aria-label={`Stats, up to ${max}, in order`}
      selectionMode="multiple"
      selectedKeys={picked}
      onSelectionChange={(keys) => {
        const next = [...keys].map(String);
        onChange([...picked.filter((key) => next.includes(key)), ...next.filter((key) => !picked.includes(key))]);
      }}
    >
      {choices.map(({ id, label, value, holds = true }) => (
        <ToggleButton key={id} id={id} className="chip-toggle stat-chip" data-zero={!holds || undefined} isDisabled={picked.length >= max && !picked.includes(id)}>
          {value !== undefined && <span className="stat-value">{value}</span>} {label}
          {picked.includes(id) && <span className="order">{picked.indexOf(id) + 1}</span>}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
