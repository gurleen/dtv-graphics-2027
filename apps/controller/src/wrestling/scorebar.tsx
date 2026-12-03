/**
 * A dual along the bottom of the show page: the dual score, the weight and period, the bout
 * score on air, the clock, and how many changes wait for a call. Start and stop are here
 * while the operator holds the clock; everything else is the Scorebug page's.
 */

import { type GameView, type Side, wrestling } from '@dtv/domain';
import { Button } from 'react-aria-components';
import { moving, useApply, useNow, useWrestling } from './live';
import './wrestling.css';

export function WrestlingScoreBar({ game }: { readonly game: GameView }) {
  const live = useWrestling(game.game.id);
  const now = useNow(moving(live));
  const apply = useApply(game.game.id);
  if (!live) return <footer className="scorebar empty">Waiting for the dual…</footer>;
  const dual = wrestling.dualScore(live);
  const aired = live.current === null ? null : wrestling.airedScore(live, live.current, now);
  const held = wrestling.heldAt(live, now).length;
  const mine = live.authority.clock === wrestling.OPERATOR;
  const team = (side: Side) => (
    <div className={`team ${side}`} data-side={side}>
      <span className="abbr">{game.sides[side].brand.abbreviation}</span>
      <span className="score" data-testid={`dual-${side}`} aria-label={`Dual score ${dual[side]}`}>
        {dual[side]}
      </span>
    </div>
  );
  return (
    <footer className="scorebar" aria-label="Dual">
      {team('away')}
      <div className="clocks">
        <span data-testid="bout-weight">{live.current ? `${live.current} lbs` : `Starts at ${live.startWeight}`}</span>
        <span className="muted" data-testid="period">
          {wrestling.periodLabel(live.period)}
        </span>
        <span className="bout-score" aria-label="Bout score on air">
          <span className="muted">bout</span> <b className="mono" data-testid="bout-away">{aired ? aired.away : '–'}</b>–<b className="mono" data-testid="bout-home">{aired ? aired.home : '–'}</b>
        </span>
        <span className="clock mono" data-testid="bout-clock">
          {wrestling.formatBoutClock(wrestling.remainingAt(live.clock, now))}
        </span>
        {mine && (
          <Button className="button small" onPress={() => void apply('Clock', [{ type: 'clock', action: live.clock.running ? 'stop' : 'start' }])}>
            {live.clock.running ? 'Stop' : 'Start'}
          </Button>
        )}
        <span className="tag held-count" data-testid="held-count" data-on={held > 0 || undefined}>
          {held} held
        </span>
      </div>
      {team('home')}
    </footer>
  );
}
