/**
 * The free panel: a button per free-panel graphic that airs it straight to program, or takes it off. The Show page and
 * every sport's Scorebug page show it. The page that shows it runs the number keys printed on its buttons.
 */

import { sameJson } from '@dtv/domain';
import type { ShowView } from '@dtv/playout';
import { Button } from 'react-aria-components';
import { useCommands } from '../app/commands';
import type { ShowActions } from './actions';

export function FreePanel(props: {
  readonly view: ShowView;
  readonly actions: ShowActions;
  /** Opens the list of the show page's keys; absent on a page where most of them do nothing. */
  readonly onKeys?: () => void;
}) {
  const { pending } = useCommands();
  return (
    <section className="panel free" aria-label="Free panel">
      <header className="panel-header">
        <h2>
          Free panel <span className="muted">· air directly</span>
        </h2>
        {props.onKeys && (
          <Button className="button small" onPress={props.onKeys}>
            Keys <kbd>?</kbd>
          </Button>
        )}
      </header>
      <div className="free-grid">
        {props.view.free.map((cue, index) => (
          <Button
            key={cue.graphic}
            className="free-button"
            data-pgm={!!cue.onProgram || undefined}
            data-error={!!cue.error || undefined}
            isPending={pending.some((command) => (command.type === 'air' && sameJson(command.ref, cue.ref)) || (command.type === 'clear' && command.slot === cue.onProgram))}
            onPress={() => props.actions.free(cue)}
          >
            <span className="free-label">{cue.label}</span>
            {cue.onProgram && <span className="tag pgm">PGM</span>}
            {index < 9 && <kbd>{index + 1}</kbd>}
            {cue.error && <span className="cue-error">{cue.error}</span>}
          </Button>
        ))}
      </div>
    </section>
  );
}
