/**
 * What every sport's Scorebug page shares: a direct cue row that shows what it would put on
 * air, and the rail of my preview, Take and program over the free panel.
 */

import { type GameLive, sameJson } from '@dtv/domain';
import { bindValues, type CueRef, type LayerId, resolveCue, type ShowView, showContext } from '@dtv/playout';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { useCommands } from '../app/commands';
import { useController } from '../app/context';
import { useShowActions } from '../show/actions';
import { FreePanel } from '../show/free-panel';
import { useFreeKeys } from '../show/keys';
import { Monitor } from '../show/monitor';

export const direct = (graphic: string, params: Record<string, unknown>) => ({ kind: 'direct', graphic, params }) as CueRef;

export type Bound = { readonly ok: true; readonly values: Readonly<Record<string, unknown>> } | { readonly ok: false; readonly error: string };

/** What a cue would put on air right now, or why it cannot air. */
export function useBound(ref: CueRef, live: GameLive | null): Bound {
  const { world, registry, show: view, outOfTown } = useController();
  if (!world || !view?.game) return { ok: false, error: 'No active game' };
  const context = showContext({ world, gameId: view.game.id, live: (game) => (live?.gameId === game ? live : undefined), now: Date.now(), outOfTown: outOfTown?.games });
  const cue = resolveCue(registry, ref, context);
  if (!cue.ok) return cue;
  try {
    return { ok: true, values: bindValues(cue.entry, { graphic: cue.graphic, params: cue.params, step: 0, overrides: {} }, context) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Air or preview one cue on `layer`, with what it would show and whether it is on program. Preview
 * empties the rest of my preview in the same command, so Take sends only the cue just previewed.
 */
export function CueRow(props: {
  readonly view: ShowView;
  readonly name: string;
  readonly cueRef: CueRef;
  readonly bound: Bound;
  readonly text: (values: Readonly<Record<string, unknown>>) => ReactNode;
  readonly layer?: LayerId;
  /** For a row the operator added: takes it off the page. Not offered while it is on air, as the row holds its Off air. */
  readonly onRemove?: () => void;
}) {
  const { operator } = useController();
  const { send, pending } = useCommands();
  const { view, cueRef, bound } = props;
  const layer = props.layer ?? 'lower';
  const onAir = sameJson(view.program[layer]?.origin, cueRef);
  const inPreview = sameJson(view.preview[layer]?.origin, cueRef);
  const airing = pending.some((command) => command.type === 'air' && sameJson(command.ref, cueRef));
  return (
    <div className="quick-row" data-pgm={onAir || undefined} data-pvw={inPreview || undefined} data-removable={props.onRemove ? true : undefined}>
      <div className="quick-text">
        <span className="quick-name">
          {props.name}
          {onAir && <span className="tag pgm">PGM</span>}
          {inPreview && <span className="tag pvw">PVW</span>}
        </span>
        {bound.ok ? <span className="quick-value">{props.text(bound.values)}</span> : <span className="cue-error">{bound.error}</span>}
      </div>
      <Button className="button small" isDisabled={!bound.ok} onPress={() => void send({ type: 'cue', operator, ref: cueRef, alone: true })}>
        Preview
      </Button>
      {onAir ? (
        <Button className="button small danger" onPress={() => void send({ type: 'clear', layer, slot: view.program[layer]!.id })}>
          Off air
        </Button>
      ) : (
        <Button className="button small primary" isDisabled={!bound.ok} isPending={airing} onPress={() => void send({ type: 'air', operator, ref: cueRef })}>
          Air
        </Button>
      )}
      {props.onRemove && (
        <Button className="button small" aria-label={`Remove ${props.name}`} isDisabled={onAir} onPress={props.onRemove}>
          ✕
        </Button>
      )}
    </div>
  );
}

/** `clears` is the layer the page's own graphics are on, for the rail's Clear. */
export function Rail(props: { readonly view: ShowView; readonly clears?: LayerId }) {
  const { operator } = useController();
  const { problem, dismiss, pending } = useCommands();
  const actions = useShowActions(undefined)!;
  const { view, clears = 'lower' } = props;
  const previewEmpty = Object.keys(view.preview).length === 0;
  useFreeKeys((index) => {
    const cue = view.free[index];
    if (cue) actions.free(cue);
  });
  return (
    <aside className="rail" aria-label="Monitors">
      <div className="rail-head">
        My preview <span className="tag pvw">PVW</span>
      </div>
      <Monitor name="preview" bus={{ kind: 'preview', operator }} className="pvw" />
      <div className="take-row">
        <Button className="button take" isDisabled={previewEmpty} isPending={pending.some((command) => command.type === 'take')} onPress={actions.take}>
          Take
        </Button>
        <Button className="button" isDisabled={previewEmpty} onPress={actions.clearPreview}>
          Clear PVW
        </Button>
        <Button className="button danger" isDisabled={!view.program[clears]} onPress={() => actions.clearLayer(clears)}>
          Clear {clears}
        </Button>
      </div>
      <div className="problem-slot">
        {problem && (
          <div className="problem-strip" role="alert" key={problem.at}>
            <span>{problem.message}</span>
            <Button className="button small" aria-label="Dismiss" onPress={dismiss}>
              ✕
            </Button>
          </div>
        )}
      </div>
      <div className="rail-head">
        Program <span className="tag pgm">PGM</span>
      </div>
      <Monitor name="program" bus={{ kind: 'program' }} className="pgm" />
      <FreePanel view={view} actions={actions} />
    </aside>
  );
}
