/**
 * A wrestling dual's live state and the one way the controller changes it. `game.watch` pushes
 * only when stored state changes, so what moves on its own (a hold running out, the clock,
 * riding time) is derived at `useNow`'s time, not waited for.
 */

import { type GameId, wrestling } from '@dtv/domain';
import { useEffect, useState } from 'react';
import { reasonOf, useCommands } from '../app/commands';
import { useController } from '../app/context';
import { useStream } from '../app/streams';

export function useWrestling(gameId: GameId): wrestling.WrestlingLive | null {
  const { api } = useController();
  const live = useStream((signal) => api.game.watch({ game: gameId }, { signal }), [api, gameId]);
  return live?.sport === 'wrestling' ? live : null;
}

/** The time now, read on every render, and a render every tenth of a second while `ticking`. */
export function useNow(ticking: boolean): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 100);
    return () => clearInterval(timer);
  }, [ticking]);
  return Date.now();
}

/** Whether anything shown changes with no command: the clock, a hold, or riding time. */
export const moving = (live: wrestling.WrestlingLive | null): boolean =>
  !!live && (live.clock.running || (live.current !== null && live.bouts[live.current].held.length > 0));

/** Sends commands as the operator; a refusal lands in the rail's problem strip, named by `what`. */
export function useApply(gameId: GameId) {
  const { api } = useController();
  const { fail } = useCommands();
  return async (what: string, commands: readonly wrestling.WrestlingCommand[]): Promise<boolean> => {
    if (commands.length === 0) return false;
    try {
      await api.game.apply({ sport: 'wrestling', gameId, source: wrestling.OPERATOR, commands: [...commands] });
      return true;
    } catch (error) {
      fail(`${what} failed: ${reasonOf(error)}`);
      return false;
    }
  };
}
