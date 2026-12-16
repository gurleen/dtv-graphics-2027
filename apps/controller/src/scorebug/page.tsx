/**
 * The scorebug page: the scorebug's sliders, and the rosters a player's lower third and sliders are built from, each
 * sent as a direct cue, beside my preview, Take and program. Every button shows the text it would put on air, so the
 * operator never airs a line unread.
 */

import { type GameId, isProgramOf, resolveGame } from '@dtv/domain';
import type { ShowView } from '@dtv/playout';
import { useController } from '../app/context';
import { useGame } from '../show/game';
import '../show/show.css';
import { WrestlingConsole } from '../wrestling/page';
import { Rail } from './cues';
import { Players } from './players';
import { Sliders } from './sliders';
import './scorebug.css';

export function ScorebugPage() {
  const { show: view } = useController();
  if (!view) return <p className="loading">Connecting…</p>;
  if (!view.game) return <p className="loading">No game is active. Activate one on the Show page.</p>;
  return <Console view={view} game={view.game.id} />;
}

function Console(props: { readonly view: ShowView; readonly game: GameId }) {
  const { world } = useController();
  const live = useGame(props.game);
  const game = world ? resolveGame(world, props.game) : undefined;
  if (!world || !game) return <p className="loading">Waiting for the game…</p>;
  if (isProgramOf(game.program, 'wrestling')) return <WrestlingConsole view={props.view} game={game} />;
  const tonight = { view: props.view, live, game, world };
  return (
    <div className="scorebug-page show-portal">
      <Sliders {...tonight} />
      <Players {...tonight} />
      <Rail view={props.view} />
    </div>
  );
}
