/**
 * The wrestling-v2 graphics for a dual meet: a scene here (its .rml and its generator) plus
 * one entry in graphics/. Run `bun run codegen` after editing a scene. Score to Break plays
 * basketball-v2's scene, so this package reads that package's scene facts.
 */

import type { Registry } from '@dtv/playout';
import { boutMatchup } from './graphics/bout-matchup';
import { boutPop } from './graphics/bout-pop';
import { boutResult } from './graphics/bout-result';
import { boutScorebug } from './graphics/bout-scorebug';
import { dualScorecard } from './graphics/dual-scorecard';
import { probableLineups } from './graphics/probable-lineups';
import { scoreToBreak } from './graphics/score-to-break';
import { featuredBout, taleOfTheTape } from './graphics/tale-of-the-tape';
import { wrestlerBio } from './graphics/wrestler-bio';
import { wrestlerLowerThird } from './graphics/wrestler-lower-third';

const ENTRIES = [boutScorebug, scoreToBreak, boutMatchup, wrestlerLowerThird, wrestlerBio, boutPop, boutResult, probableLineups, dualScorecard, taleOfTheTape, featuredBout] as const;

type Entry = (typeof ENTRIES)[number];

// Object.fromEntries loses the literal ids; the mapped type restores them.
export const WRESTLING_V2 = Object.fromEntries(ENTRIES.map((entry) => [entry.id, entry])) as { readonly [E in Entry as E['id']]: E };

if (Object.keys(WRESTLING_V2).length !== ENTRIES.length) throw new Error('Two wrestling-v2 graphics share an id');
WRESTLING_V2 satisfies Registry;

export { SCENES, type SceneKey } from './scenes.gen';
export { demoDual } from './demo';
