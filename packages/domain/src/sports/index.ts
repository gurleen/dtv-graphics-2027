/**
 * The sport registry. Every sport-specific type and rule hangs off one row here, so a new
 * sport is a module in this folder and one line in SPORT_MODULES; the `satisfies` makes a
 * missing sport a compile error.
 */

import { z } from 'zod';
import { GameId, type PlayerId, SourceId } from '../ids';
import type { EpochMs, Side } from '../primitives';
import { isProgramOf, type ProgramCode, type ProgramOf, type Sport } from '../programs';
import * as basketball from './basketball';
import type { ApplyResult } from './shared';
import * as wrestling from './wrestling';

type NamedPlayer = { readonly player: PlayerId; readonly side: Side | null };

interface SportModule<Live, Command, Program> {
  readonly live: z.ZodType<Live>;
  readonly command: z.ZodType<Command>;
  readonly initial: (gameId: GameId, program: Program) => Live;
  readonly apply: (live: Live, command: Command, context: { source: SourceId; now: EpochMs }) => ApplyResult<Live>;
  /** The earliest moment any displayed value derived from `live` changes on its own. */
  readonly nextChange: (live: Live, now: EpochMs) => EpochMs | null;
  /** The players a command names, each with the side it puts them on, or null for either team. */
  readonly players: (command: Command) => readonly NamedPlayer[];
}

interface SportTypes {
  basketball: { live: basketball.BasketballLive; command: basketball.BasketballCommand };
  wrestling: { live: wrestling.WrestlingLive; command: wrestling.WrestlingCommand };
}

const earliest = (times: readonly (EpochMs | null)[]): EpochMs | null => {
  const known = times.filter((time): time is EpochMs => time !== null);
  return known.length ? Math.min(...known) : null;
};

export const SPORT_MODULES = {
  basketball: {
    live: basketball.BasketballLive,
    command: basketball.BasketballCommand,
    initial: basketball.initialBasketball,
    apply: basketball.applyBasketball,
    nextChange: (live, now) =>
      earliest([
        basketball.nextDisplayChange(live.clock, now, 'game'),
        basketball.nextShotClockChange(live, now),
      ]),
    players: (command) => {
      if (command.type === 'starters' || command.type === 'onCourt') return command.players.map((player) => ({ player, side: command.side }));
      if (command.type === 'playerLine') return [{ player: command.player, side: null }];
      return [];
    },
  },
  wrestling: {
    live: wrestling.WrestlingLive,
    command: wrestling.WrestlingCommand,
    initial: wrestling.initialWrestling,
    apply: wrestling.applyWrestling,
    nextChange: wrestling.nextChange,
    players: (command) => (command.type === 'lineup' && command.player ? [{ player: command.player, side: command.side }] : []),
  },
} as const satisfies {
  [S in Sport]: SportModule<SportTypes[S]['live'], SportTypes[S]['command'], ProgramOf<S>>;
};

/** Live state of any game, discriminated by `sport`. Stored per game, apart from the game's schedule data. */
export const GameLive = z.discriminatedUnion('sport', [basketball.BasketballLive, wrestling.WrestlingLive]);
export type GameLive = z.infer<typeof GameLive>;

/**
 * One call's worth of live updates. Discriminated by sport so a caller gets the right
 * command type; the store rejects a sport that does not match the game.
 */
export const GameApplyInput = z.discriminatedUnion('sport', [
  z.object({
    sport: z.literal('basketball'),
    gameId: GameId,
    source: SourceId,
    commands: z.array(basketball.BasketballCommand).min(1),
  }),
  z.object({
    sport: z.literal('wrestling'),
    gameId: GameId,
    source: SourceId,
    commands: z.array(wrestling.WrestlingCommand).min(1),
  }),
]);
export type GameApplyInput = z.infer<typeof GameApplyInput>;

/** A new game's live state, from its program's sport. */
export function initialLive(gameId: GameId, program: ProgramCode): GameLive {
  if (isProgramOf(program, 'basketball')) return SPORT_MODULES.basketball.initial(gameId, program);
  if (isProgramOf(program, 'wrestling')) return SPORT_MODULES.wrestling.initial(gameId, program);
  throw new Error(`no sport module for program ${program}`);
}

/** Folds every command into `live` in order, stopping at the first one the source may not write. */
function applyAll<L, C>(module: SportModule<L, C, never>, live: L, commands: readonly C[], context: { source: SourceId; now: EpochMs }): ApplyResult<L> {
  let next = live;
  for (const command of commands) {
    const result = module.apply(next, command, context);
    if (!result.ok) return result;
    next = result.live;
  }
  return { ok: true, live: next };
}

/** Applies a call's commands to a game's live state; null when the input names another sport than the state's. */
export function applyLive(live: GameLive, input: GameApplyInput, now: EpochMs): ApplyResult<GameLive> | null {
  const context = { source: input.source, now };
  if (input.sport === 'basketball' && live.sport === 'basketball') return applyAll(SPORT_MODULES.basketball, live, input.commands, context);
  if (input.sport === 'wrestling' && live.sport === 'wrestling') return applyAll(SPORT_MODULES.wrestling, live, input.commands, context);
  return null;
}

export function nextLiveChange(live: GameLive, now: EpochMs): EpochMs | null {
  return live.sport === 'basketball' ? SPORT_MODULES.basketball.nextChange(live, now) : SPORT_MODULES.wrestling.nextChange(live, now);
}

/** Every player a call's commands name, each with the side it puts them on, or null for either team. */
export function playersNamed(input: GameApplyInput): readonly NamedPlayer[] {
  if (input.sport === 'basketball') return input.commands.flatMap<NamedPlayer>(SPORT_MODULES.basketball.players);
  return input.commands.flatMap<NamedPlayer>(SPORT_MODULES.wrestling.players);
}

export { basketball, wrestling };
