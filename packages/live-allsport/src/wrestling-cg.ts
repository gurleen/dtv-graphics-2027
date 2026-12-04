/**
 * The wrestling board in the AllSport CG output: the same `SOH <text> <2 hex checksum> EOT` framing as basketball's
 * (`cg.ts` frames it), with a 47-character text. Pure; no IO.
 *
 * No public source documents this layout; it was mapped from a key-press capture of our console with `scripts/sniff.ts`
 * on 2026-12-04. Blood and injury time are read from where their resting values (NCAA's 5:00 and 1:30) sit and are
 * unconfirmed, and the CG output likely does not send them live. The console sends the clock and the advantage time in alternate frames,
 * about half a second apart.
 */

import type { Side, Sides } from '@dtv/domain';
import { parseTime, type Time } from './basketball';

/** `[start, length]`, zero-based into the text. Home is `home`, Guest is `away`. */
export const WRESTLING_CG_FIELDS = {
  clock: [0, 7],
  /** `s` while the main clock is stopped. */
  clockStopped: [7, 1],
  /** The dual (team) score, then the bout (match) score, two digits each. */
  teamScoreHome: [8, 2],
  teamScoreAway: [10, 2],
  scoreHome: [12, 2],
  scoreAway: [14, 2],
  period: [16, 1],
  /** Net advantage (riding) time, `m:ss`, whole seconds. */
  advantage: [17, 8],
  /** `<` while home holds the net advantage, `>` while guest does; it stays on at 0:00 until the other side gains. */
  advantageHome: [25, 1],
  advantageAway: [26, 1],
  /** Unconfirmed: which pair is blood and which injury, and which of each is home. The resting values are NCAA's 5:00 and 1:30. */
  bloodHome: [27, 5],
  bloodAway: [32, 5],
  injuryHome: [37, 5],
  injuryAway: [42, 5],
} as const satisfies Record<string, readonly [number, number]>;

export type WrestlingCgFieldName = keyof typeof WRESTLING_CG_FIELDS;

export const WRESTLING_CG_LENGTH = 47;

/** How long a timer may show one value and still count as running: the console repeats a frame now and then. */
const TICK_HOLD_MS = 1_500;

export interface WrestlingBoard {
  readonly clock: { readonly remainingMs: number; readonly running: boolean; readonly precisionMs: number } | undefined;
  /** The console's period number: 1 to 3, then the overtime periods it counts on from there. */
  readonly period: number | undefined;
  readonly score: Sides<number | undefined>;
  readonly teamScore: Sides<number | undefined>;
  /**
   * The console keeps one net advantage clock: `side` is who has banked more, `ms` by how much. `top` is who it
   * shows in control now, read from the clock's direction: rising for `side`, falling for the other, still for neither.
   */
  readonly advantage: { readonly ms: number; readonly side: Side | null; readonly top: Side | null } | undefined;
  readonly blood: Sides<Time | undefined>;
  readonly injury: Sides<Time | undefined>;
}

/** A text with `values` written into their fields, each padded on the left to the field's length. For tests and a pretend console. */
export function wrestlingCgText(values: Partial<Record<WrestlingCgFieldName, string>>, base = ' '.repeat(WRESTLING_CG_LENGTH)): string {
  let text = base.padEnd(WRESTLING_CG_LENGTH, ' ');
  for (const [name, value] of Object.entries(values)) {
    const [start, length] = WRESTLING_CG_FIELDS[name as WrestlingCgFieldName];
    text = text.slice(0, start) + value.padStart(length, ' ').slice(-length) + text.slice(start + length);
  }
  return text;
}

export function createWrestlingCgBoard() {
  let text: string | undefined;
  let advantageShown: number | undefined;
  let advantageMovedAt = -Infinity;
  let advantageRising = false;

  const field = (name: WrestlingCgFieldName) => {
    const [start, length] = WRESTLING_CG_FIELDS[name];
    return text!.slice(start, start + length);
  };
  const integer = (name: WrestlingCgFieldName) => {
    const value = field(name).trim();
    return /^\d+$/.test(value) ? Number(value) : undefined;
  };
  const time = (name: WrestlingCgFieldName) => parseTime(field(name)) ?? undefined;
  const leader = (): Side | null => (field('advantageHome') === '<' ? 'home' : field('advantageAway') === '>' ? 'away' : null);

  return {
    apply(message: string, now: number) {
      if (message.length < WRESTLING_CG_LENGTH) return;
      text = message;
      const shown = time('advantage')?.remainingMs;
      if (shown !== undefined && advantageShown !== undefined && shown !== advantageShown) {
        advantageMovedAt = now;
        advantageRising = shown > advantageShown;
      }
      advantageShown = shown;
    },
    read(now: number): WrestlingBoard {
      const none = { away: undefined, home: undefined };
      if (text === undefined) return { clock: undefined, period: undefined, score: none, teamScore: none, advantage: undefined, blood: none, injury: none };
      const shown = time('clock');
      const advantage = time('advantage');
      const marked = leader();
      const side = advantage && advantage.remainingMs > 0 ? marked : null;
      const moving = now - advantageMovedAt <= TICK_HOLD_MS;
      const other = marked === 'home' ? 'away' : marked === 'away' ? 'home' : null;
      return {
        clock: shown ? { ...shown, running: field('clockStopped') !== 's' && shown.remainingMs > 0 } : undefined,
        period: integer('period') || undefined,
        score: { home: integer('scoreHome'), away: integer('scoreAway') },
        teamScore: { home: integer('teamScoreHome'), away: integer('teamScoreAway') },
        advantage: advantage && { ms: advantage.remainingMs, side, top: moving ? (advantageRising ? marked : other) : null },
        blood: { home: time('bloodHome'), away: time('bloodAway') },
        injury: { home: time('injuryHome'), away: time('injuryAway') },
      };
    },
  };
}
