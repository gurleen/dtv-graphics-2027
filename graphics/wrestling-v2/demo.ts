/**
 * The seeded dual at the moments the scenes' Default instances show, reached through the
 * commands an operator would send. The seed starts the dual before its first bout, so the
 * golden test and the stakeholder site play these instead.
 *
 *   bout     157 on the mat in the 2nd, Brooks up 5-4 with 0:47 of riding time and 1:24 left,
 *            after Lehigh's major at 133, Drexel's decision at 141 and Lehigh's fall at 149
 *   between  Brooks has won 157 8-5 and 165 is up next: Lehigh leads the dual 10-6
 */

import { type EpochMs, OPERATOR, wrestling } from '@dtv/domain';

type Command = wrestling.WrestlingCommand;

const fold = (live: wrestling.WrestlingLive, commands: readonly Command[], now: EpochMs) =>
  commands.reduce((state, command) => {
    const applied = wrestling.applyWrestling(state, command, { source: OPERATOR, now });
    if (!applied.ok) throw new Error(`The demo dual refused ${command.type}: ${applied.reason}`);
    return applied.live;
  }, live);

/** Direct mode puts each score straight on air, so nothing is held when the moment shows. */
const scores = (away: number, home: number): Command[] => [
  { type: 'scoringMode', mode: 'direct' },
  { type: 'score', side: 'away', value: away },
  { type: 'score', side: 'home', value: home },
  { type: 'scoringMode', mode: 'call' },
];

export function demoDual(seeded: wrestling.WrestlingLive, now: EpochMs): { readonly bout: wrestling.WrestlingLive; readonly between: wrestling.WrestlingLive } {
  // A minute earlier, so no gain is still on the bug at `now`.
  const at = now - 60_000;
  const bout = fold(
    seeded,
    [
      { type: 'phase', phase: 'live' },
      { type: 'result', weight: '133', result: { type: 'decision', winner: 'away', score: { away: 12, home: 3 } } },
      { type: 'result', weight: '141', result: { type: 'decision', winner: 'home', score: { away: 1, home: 4 } } },
      { type: 'result', weight: '149', result: { type: 'fall', winner: 'away', atMs: 252_000 } },
      { type: 'current', weight: '157' },
      { type: 'started', started: true },
      { type: 'period', period: 2 },
      { type: 'clockSet', remainingMs: 84_000, running: false },
      ...scores(4, 5),
      { type: 'riding', ms: { away: 0, home: 47_000 } },
    ],
    at,
  );
  const between = fold(
    bout,
    [
      ...scores(5, 8),
      { type: 'result', weight: '157', result: { type: 'decision', winner: 'home', score: { away: 5, home: 8 } } },
      { type: 'current', weight: '165' },
      { type: 'period', period: 1 },
      { type: 'clockSet', remainingMs: wrestling.PERIOD_MS[1], running: false },
    ],
    at,
  );
  return { bout, between };
}
