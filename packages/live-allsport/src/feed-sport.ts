/** What differs between the sports the feed can drive, in one table: how a console's bytes become a board, how a board becomes commands, and how a command reads in the log. */

import { basketball, type Sport, wrestling } from '@dtv/domain';
import type { SourceId } from '@dtv/domain';
import { type AllsportGroup, commandsFor, NOTHING_SENT } from './commands';
import { createDecoder, type Format } from './decoder';
import { createCgFramer } from './cg';
import { NOTHING_WRESTLING_SENT, type WrestlingFeedGroup, wrestlingCommandsFor } from './wrestling-commands';
import { createWrestlingCgBoard } from './wrestling-cg';

/** The body of a `game.apply` call, which names its sport. */
export type Apply =
  | { readonly sport: 'basketball'; readonly commands: basketball.BasketballCommand[] }
  | { readonly sport: 'wrestling'; readonly commands: wrestling.WrestlingCommand[] };

export interface Plan {
  readonly apply: Apply;
  /** One line per meaningful change in `apply`, for the log once it is written. */
  readonly lines: readonly string[];
  /** Records `apply` as written; skip it if the write fails. */
  commit(): void;
}

/** A console being read: bytes in, the next write out. */
export interface Session {
  /** Returns how many frames were dropped for a bad checksum or an unknown shape. */
  push(chunk: Uint8Array, now: number): number;
  plan(now: number): Plan;
}

export interface FeedSport {
  /** The only source that may hand a group to the feed or take it back. */
  readonly operator: SourceId;
  /** The serial formats this sport's decoder reads. */
  readonly formats: readonly Format[];
  /** The field groups the feed holds, given `--score`. */
  groups(score: boolean): readonly string[];
  open(format: Format, groups: readonly string[]): Session;
  /** Hands `groups` to `to`; with `from`, only the groups `from` still holds. */
  authority(groups: readonly string[], to: SourceId, from?: SourceId): Apply;
}

const basketballSport: FeedSport = {
  operator: basketball.OPERATOR,
  formats: ['rtd', 'cg'],
  groups: (score) => (score ? ['clock', 'score'] : ['clock']),
  open(format, groups) {
    const decoder = createDecoder(format);
    let sent = NOTHING_SENT;
    return {
      push: (chunk, now) => decoder.push(chunk, now),
      plan(now) {
        const next = commandsFor(decoder.read(), sent, now, groups as readonly AllsportGroup[]);
        const lines = next.commands.flatMap((command) => {
          if (command.type === 'clockSet' && command.running !== (sent.clock?.running ?? false)) return [`clock ${command.running ? 'started' : 'stopped'} at ${basketball.formatGameClock(command.remainingMs)}`];
          if (command.type === 'score') return [`score ${command.side} ${command.value}`];
          if (command.type === 'period') return [`period ${command.period}`];
          return [];
        });
        return { apply: { sport: 'basketball', commands: next.commands }, lines, commit: () => void (sent = next.sent) };
      },
    };
  },
  authority: (groups, to, from) => ({
    sport: 'basketball',
    commands: groups.map((group) => ({ type: 'authority', group: group as AllsportGroup, source: to, from })),
  }),
};

const wrestlingSport: FeedSport = {
  operator: wrestling.OPERATOR,
  formats: ['cg'],
  groups: (score) => (score ? ['clock', 'score', 'riding'] : ['clock', 'riding']),
  open(_format, groups) {
    const framer = createCgFramer();
    const board = createWrestlingCgBoard();
    let sent = NOTHING_WRESTLING_SENT;
    return {
      push(chunk, now) {
        let dropped = 0;
        for (const frame of framer.push(chunk)) {
          if (frame.kind === 'rejected') dropped++;
          else board.apply(frame.text, now);
        }
        return dropped;
      },
      plan(now) {
        const next = wrestlingCommandsFor(board.read(now), sent, now, groups as readonly WrestlingFeedGroup[]);
        const lines = next.commands.flatMap((command) => {
          if (command.type === 'clockSet' && command.running !== (sent.clock?.running ?? false)) return [`clock ${command.running ? 'started' : 'stopped'} at ${wrestling.formatBoutClock(command.remainingMs)}`];
          if (command.type === 'score') return [`score ${command.side} ${command.value}`];
          if (command.type === 'period') return [`period ${command.period}`];
          if (command.type === 'top') return [`${command.side ?? 'nobody'} on top`];
          return [];
        });
        return { apply: { sport: 'wrestling', commands: next.commands }, lines, commit: () => void (sent = next.sent) };
      },
    };
  },
  authority: (groups, to, from) => ({
    sport: 'wrestling',
    commands: groups.map((group) => ({ type: 'authority', group: group as WrestlingFeedGroup, source: to, from })),
  }),
};

export const SPORT_FEEDS: Readonly<Partial<Record<Sport, FeedSport>>> = { basketball: basketballSport, wrestling: wrestlingSport };
