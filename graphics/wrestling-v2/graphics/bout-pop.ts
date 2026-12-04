import { type Player, Side, wrestling } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { BoutWeight, classYearName, fail, fullName, playerOf, rankOf, requireDual, requireWrestler, requireWrestling, SEPARATOR, seasonStatsOf, weightOf } from './shared';

const OTHER = { away: 'home', home: 'away' } as const satisfies Record<Side, Side>;

/** The NCAA's allowances, as the pop states them. */
const TIMEOUTS = {
  injury: { label: 'Injury time', detail: '1:30 of injury time allowed per match' },
  blood: { label: 'Blood time', detail: '5:00 of blood time allowed per match' },
  recovery: { label: 'Recovery time', detail: 'Up to 2:00 to recover from an illegal hold or unnecessary roughness' },
} as const;
type TimeoutKind = keyof typeof TIMEOUTS;

/**
 * What a coach can challenge (NCAA Men's Wrestling Rules 3.13.4): any wrestling-related call or no-call in the
 * challenged sequence, except a fall and calls on coach behavior. These are the usual ones, worded as the challenging
 * coach would put them; `{us}` is the challenging side's wrestler and `{them}` the opponent, by surname.
 */
const CHALLENGES = {
  takedown: { label: 'Takedown for us', text: '{us} should be awarded a takedown' },
  noTakedown: { label: 'No takedown for them', text: 'No takedown for {them}' },
  escape: { label: 'Escape for us', text: '{us} should be awarded an escape' },
  reversal: { label: 'Reversal for us', text: '{us} should be awarded a reversal' },
  noReversal: { label: 'No reversal for them', text: 'No reversal for {them}' },
  nearFall: { label: 'Near fall for us', text: '{us} should score near fall' },
  noNearFall: { label: 'No near fall for them', text: 'No near fall for {them}' },
  inBounds: { label: 'In bounds', text: 'The points were scored in bounds' },
  outOfBounds: { label: 'Out of bounds', text: 'The action was out of bounds' },
  beforeTime: { label: 'Before time expired', text: 'The points came before time expired' },
  afterTime: { label: 'After time expired', text: 'The points came after time expired' },
  illegalHold: { label: 'Illegal hold by them', text: 'Illegal hold by {them}' },
  notIllegal: { label: 'Not an illegal hold', text: '{us} did not use an illegal hold' },
  stalling: { label: 'Stalling on them', text: '{them} should be called for stalling' },
  noStalling: { label: 'No stalling on us', text: 'No stalling on {us}' },
  custom: { label: 'Custom text', text: '' },
} as const;
type ChallengeCall = keyof typeof CHALLENGES;

/** The outcome, and what it does to the team's one challenge in a dual (3.13.9a, 3.13.9g). */
const RULINGS = {
  pending: { label: 'Under review', text: '' },
  overturned: { label: 'Overturned', text: 'Call overturned  ·  {team} keeps its challenge' },
  stands: { label: 'Call stands', text: 'Call stands  ·  {team} loses its challenge' },
} as const;

/** What each stall call costs, by the count it brings the wrestler to. */
const STALL_STEPS = [
  null,
  (opponent: string) => `Warning  ·  the next call is a point for ${opponent}`,
  (opponent: string) => `Point to ${opponent}  ·  the next call is another point`,
  (opponent: string) => `Second point to ${opponent}  ·  the next call is two points`,
  (opponent: string) => `Two points to ${opponent}  ·  the next call is a disqualification`,
] as const;

const Pop = z.discriminatedUnion('kind', [
  /** Who the wrestler is: class, national rank, record and bonus wins. */
  z.object({ kind: z.literal('wrestler'), side: Side, weight: BoutWeight }),
  z.object({ kind: z.literal('hometown'), side: Side, weight: BoutWeight }),
  /** Both wrestlers' national ranks, when at least one is ranked. */
  z.object({ kind: z.literal('rankedMatchup'), weight: BoutWeight }),
  /** The bout after this one. */
  z.object({ kind: z.literal('onDeck') }),
  /** Where one team stands in the dual and what the bout on the mat can do for it. */
  z.object({ kind: z.literal('dualMath'), side: Side }),
  /** The riding-time advantage on the mat, and how far it is from a point. */
  z.object({ kind: z.literal('ridingTime') }),
  /** A stall call on one wrestler and what the next one costs. */
  z.object({ kind: z.literal('stalling'), side: Side }),
  z.object({ kind: z.literal('timeout'), side: Side, timeout: z.enum(['injury', 'blood', 'recovery']).meta({ labels: { injury: 'Injury time', blood: 'Blood time', recovery: 'Recovery time' } }) }),
  /** A coach challenges a call on the bout on the mat: a usual call or typed text, then the ruling. */
  z.object({
    kind: z.literal('challenge'),
    side: Side,
    call: z.enum(Object.keys(CHALLENGES) as [ChallengeCall, ...ChallengeCall[]]).meta({ labels: Object.fromEntries(Object.entries(CHALLENGES).map(([key, each]) => [key, each.label])) }),
    /** The challenge in the coach's words, when none of the usual calls fits. */
    text: z.string().default(''),
    ruling: z.enum(['pending', 'overturned', 'stands']).meta({ labels: Object.fromEntries(Object.entries(RULINGS).map(([key, each]) => [key, each.label])) }).default('pending'),
  }),
  z.object({ kind: z.literal('custom'), side: Side.optional(), kicker: z.string().default(''), title: z.string().min(1), detail: z.string().default('') }),
]);
type Pop = z.output<typeof Pop>;

type Lines = { readonly kicker: string; readonly title: string; readonly tag?: string; readonly detail: string; readonly side?: Side };

const ranked = (player: Player, name: string) => (player.rank ? `#${player.rank} ${name}` : name);

/** The wrestler at a weight on one side, and their team. */
function wrestlerOf(context: BindContext, side: Side, weight: z.output<typeof BoutWeight>) {
  const game = requireDual(context);
  const live = requireWrestling(context);
  const at = weightOf(live, weight);
  return { ...requireWrestler(context, game, at, live.bouts[at], side), weight: at, game, live };
}

/** `Rutgers leads 10-3`, and what a result in the bout on the mat would do. */
function dualMath(context: BindContext, side: Side): Lines {
  const game = requireDual(context);
  const live = requireWrestling(context);
  const team = game.sides[side].school.shortName;
  const score = wrestling.dualScore(live);
  const mine = score[side];
  const theirs = score[OTHER[side]];
  const open = wrestling.WEIGHTS.filter((weight) => live.bouts[weight].result === null).length;
  const status = mine > theirs ? `${team} leads ${mine}-${theirs}` : mine < theirs ? `${team} trails ${mine}-${theirs}` : `Tied ${mine}-${theirs}`;
  const most = open * wrestling.RESULT_KINDS.fall.teamPoints;
  if (mine - theirs > most) return { kicker: game.sides[side].brand.abbreviation, title: status, detail: `${team} has clinched the dual`, side };
  if (theirs - mine > most) return { kicker: game.sides[side].brand.abbreviation, title: status, detail: `${team} can no longer win the dual`, side };
  const kinds = (['decision', 'major', 'techFall', 'fall'] as const).map((kind) => ({ kind, points: wrestling.RESULT_KINDS[kind].teamPoints }));
  const name = { decision: 'a decision', major: 'a major', techFall: 'a tech fall', fall: 'a fall' } as const;
  const ties = kinds.find(({ points }) => mine + points === theirs);
  const leads = kinds.find(({ points }) => mine + points > theirs);
  const left = `${open} bout${open === 1 ? '' : 's'} left`;
  let detail: string;
  if (mine > theirs) detail = `A win here keeps ${team} ahead  ·  ${left}`;
  else if (leads && ties) detail = `${name[ties.kind]} here ties it  ·  ${name[leads.kind]} takes the lead`;
  else if (leads) detail = `${name[leads.kind]} here puts ${team} ahead`;
  else if (ties) detail = `Only ${name[ties.kind]} here ties it`;
  else detail = `Even a fall here leaves ${team} behind  ·  ${left}`;
  return { kicker: game.sides[side].brand.abbreviation, title: status, detail: detail.charAt(0).toUpperCase() + detail.slice(1), side };
}

/** What the pop says, in natural case. */
function popLines(pop: Pop, context: BindContext): Lines {
  switch (pop.kind) {
    case 'wrestler': {
      const { player, team } = wrestlerOf(context, pop.side, pop.weight);
      const season = seasonStatsOf(context.world, player.id);
      const [record, ...bonus] = season && season.wins + season.losses > 0 ? wrestling.seasonLine(season) : [];
      const facts = [player.rank ? `#${player.rank} nationally` : '', record ? `${record} this season` : '', ...bonus].filter(Boolean);
      return { kicker: team.brand.abbreviation, title: fullName(player), tag: classYearName(player), detail: facts.join(SEPARATOR), side: pop.side };
    }
    case 'hometown': {
      const { player, team } = wrestlerOf(context, pop.side, pop.weight);
      if (!player.hometown) fail(`${fullName(player)} has no hometown`);
      return { kicker: team.brand.abbreviation, title: fullName(player), detail: `Hometown  ·  ${player.hometown}`, side: pop.side };
    }
    case 'rankedMatchup': {
      const away = wrestlerOf(context, 'away', pop.weight);
      const home = wrestlerOf(context, 'home', pop.weight);
      if (!away.player.rank && !home.player.rank) fail(`Neither wrestler at ${away.weight} is ranked`);
      const both = away.player.rank && home.player.rank;
      return {
        kicker: both ? 'Ranked matchup' : 'Ranked',
        title: `${ranked(away.player, away.player.lastName)} vs. ${ranked(home.player, home.player.lastName)}`,
        detail: `${away.weight} lbs  ·  ${away.team.brand.abbreviation} vs. ${home.team.brand.abbreviation}`,
      };
    }
    case 'onDeck': {
      const game = requireDual(context);
      const live = requireWrestling(context);
      const next = wrestling.nextWeight(live) ?? fail('No bout follows this one');
      const bout = live.bouts[next];
      const one = (side: Side) => {
        const found = bout[side] ? playerOf(context.world, bout[side]!).player : null;
        return found ? `${ranked(found, fullName(found))} (${game.sides[side].brand.abbreviation})` : `${game.sides[side].brand.abbreviation} TBA`;
      };
      return { kicker: 'On deck', title: `${next} lbs`, detail: `${one('away')} vs. ${one('home')}` };
    }
    case 'dualMath':
      return dualMath(context, pop.side);
    case 'ridingTime': {
      const game = requireDual(context);
      const live = requireWrestling(context);
      const weight = wrestling.bugWeight(live);
      const riding = wrestling.ridingAt(live, weight, context.now);
      const leader = riding.leader ?? fail('Neither wrestler has a riding-time advantage');
      const { ms } = riding;
      const { player } = requireWrestler(context, game, weight, live.bouts[weight], leader);
      const short = wrestling.RIDING_POINT_MS - ms;
      return {
        kicker: game.sides[leader].brand.abbreviation,
        title: `${player.lastName}  ${wrestling.formatBoutClock(ms)}`,
        tag: 'Riding time',
        detail: short <= 0 ? 'A point at the end of the bout' : `${wrestling.formatBoutClock(short)} more for a point at the end of the bout`,
        side: leader,
      };
    }
    case 'stalling': {
      const game = requireDual(context);
      const live = requireWrestling(context);
      const weight = wrestling.bugWeight(live);
      const bout = live.bouts[weight];
      const { player } = requireWrestler(context, game, weight, bout, pop.side);
      const opponent = requireWrestler(context, game, weight, bout, OTHER[pop.side]).player.lastName;
      const count = bout.stalls[pop.side];
      if (count === 0) fail(`${fullName(player)} has no stall call`);
      const step = STALL_STEPS[count];
      return {
        kicker: game.sides[pop.side].brand.abbreviation,
        title: fullName(player),
        tag: 'Stalling',
        detail: step ? step(opponent) : `Disqualified for stalling`,
        side: pop.side,
      };
    }
    case 'timeout': {
      const { player, team } = wrestlerOf(context, pop.side, 'current');
      const timeout = TIMEOUTS[pop.timeout as TimeoutKind];
      return { kicker: team.brand.abbreviation, title: fullName(player), tag: timeout.label, detail: timeout.detail, side: pop.side };
    }
    case 'challenge': {
      const game = requireDual(context);
      const live = requireWrestling(context);
      const weight = wrestling.bugWeight(live);
      const bout = live.bouts[weight];
      const surname = (side: Side) => (bout[side] ? playerOf(context.world, bout[side]!).player.lastName : game.sides[side].school.shortName);
      const call = pop.call === 'custom' ? pop.text.trim() || fail('A custom challenge needs its text') : CHALLENGES[pop.call].text;
      const said = call.replaceAll('{us}', surname(pop.side)).replaceAll('{them}', surname(OTHER[pop.side]));
      const ruling = RULINGS[pop.ruling].text.replaceAll('{team}', game.sides[pop.side].school.shortName);
      return {
        kicker: game.sides[pop.side].brand.abbreviation,
        title: "Coach's challenge",
        detail: ruling ? `${said}  ·  ${ruling}` : said,
        side: pop.side,
      };
    }
    case 'custom':
      return { kicker: pop.kicker, title: pop.title, detail: pop.detail, side: pop.side };
  }
}

const KIND_LABELS: Record<Pop['kind'], string> = {
  wrestler: 'Wrestler', hometown: 'Hometown', rankedMatchup: 'Ranked matchup', onDeck: 'On deck', dualMath: 'Dual math',
  ridingTime: 'Riding time', stalling: 'Stalling', timeout: 'Time out', challenge: "Coach's challenge", custom: 'Custom',
};

/**
 * A two-line pop beside the bout scorebug: a wrestler's line, a ranked matchup, the dual math,
 * riding time, a stall call, a timeout, a challenge, the bout on deck, or anything typed.
 */
export const boutPop = defineGraphic({
  id: 'wrestling-v2/bout-pop',
  scene: SCENES.bout_pop,
  params: Pop,
})({
  name: 'Bout Pop',
  sport: 'wrestling',
  layer: 'lower',
  demo: { kind: 'wrestler', side: 'away', weight: '157' },
  site: 'with-scorebug',
  label: (params, context) => {
    const side = 'side' in params && params.side ? ` · ${context.game?.sides[params.side].brand.abbreviation ?? params.side}` : '';
    return `Pop · ${params.kind === 'custom' ? params.title : KIND_LABELS[params.kind]}${side}`;
  },
  bind(params, context) {
    const lines = popLines(params, context);
    // The marker takes the team's secondary colour, as the scorebug's rows do: a primary like Drexel's navy vanishes on dark glass.
    const accent = lines.side ? context.game?.sides[lines.side].brand.secondaryColor : undefined;
    return {
      kicker: lines.kicker,
      title: lines.title,
      tag: lines.tag ?? '',
      detail: lines.detail,
      accented: accent !== undefined,
      accentColor: accent ?? context.game?.sides.home.brand.secondaryColor ?? fail('The show has no game'),
    };
  },
});
