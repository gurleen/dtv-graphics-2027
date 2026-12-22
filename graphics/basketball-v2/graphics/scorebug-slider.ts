import { basketball, isProgramOf, resolveTeam, Side, TalentId, type TeamView } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { infoColumnWidth } from '../slider_fit';
import { fail, glassColor, nextGameOf, ranked, requireBasketball, requireBasketballGame, requireGame, teamLinesTonight, WHITE } from './shared';
import { talentLabel, talentRows } from './talent';

const COLUMNS = 3;

const InsightKind = z.enum(Object.keys(basketball.INSIGHTS) as [basketball.InsightKind, ...basketball.InsightKind[]]).meta({ labels: basketball.INSIGHTS });

const Line = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('venue') }),
  z.object({ kind: z.literal('commentators'), talents: z.array(TalentId).min(1).max(COLUMNS) }),
  /** The sideline reporter, while they talk. */
  z.object({ kind: z.literal('reporting'), talent: TalentId }),
  /** The names an operator typed on the show, else the stats feed's, read live so a correction shows on air. */
  z.object({ kind: z.literal('officials') }),
  /**
   * What the play by play says about one team. `insights` narrows the kinds; none picked shows every one that holds.
   * `asOf` is the shot count when the cue was cued, which `pin` writes; the form does not show it.
   */
  z.object({ kind: z.literal('insights'), side: Side, insights: z.array(InsightKind).default([]), asOf: z.number().int().nonnegative().optional() }),
  /** The team's players in or near foul trouble. */
  z.object({ kind: z.literal('fouls'), side: Side }),
  z.object({ kind: z.literal('nextHomeGame') }),
  z.object({ kind: z.literal('custom'), title: z.string().min(1), subtitle: z.string().min(1) }),
]);
type Line = z.output<typeof Line>;

/** What the slab says, in natural case: a headline over a detail in each column. */
interface Words {
  readonly columns: readonly { readonly headline: string; readonly detail: string }[];
  /** The team the line is about. Its logo starts the slab, and both rows take its colours. */
  readonly about?: TeamView;
}

const MIN_FOULS = 2;

/** `Saturday, December 19`, as the ISO string writes the date. The time is left out: an unconfirmed one is stored as 7:00. */
const dayOf = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

function wordsOf(line: Line, context: BindContext): Words {
  switch (line.kind) {
    case 'venue': {
      const venue = requireGame(context).venue ?? fail('The game has no venue');
      return { columns: [{ headline: venue.name, detail: `${venue.city}, ${venue.state}` }] };
    }
    case 'commentators':
      return { columns: talentRows(line.talents, context).map(({ name, role }) => ({ headline: name, detail: role })) };
    case 'reporting':
      return { columns: talentRows([line.talent], context).map(({ name }) => ({ headline: name, detail: 'Reporting' })) };
    case 'officials': {
      const names = context.show?.officials ?? (context.live?.sport === 'basketball' ? context.live.officials : []);
      if (names.length === 0) fail('The officials are not known yet');
      return { columns: names.slice(0, COLUMNS).map((name) => ({ headline: name, detail: 'Official' })) };
    }
    case 'insights': {
      const { program, sides } = requireBasketballGame(context);
      const live = requireBasketball(context);
      const about = sides[line.side];
      if (live.shots.length === 0) fail('The game has no play by play yet');
      const found = basketball
        .insights(program, live, line.side, context.now, line.asOf)
        .filter((insight) => line.insights.length === 0 || line.insights.includes(insight.kind));
      return { about, columns: found.length > 0 ? found : fail(`Nothing stands out about ${about.school.shortName} right now`) };
    }
    case 'fouls': {
      const about = requireGame(context).sides[line.side];
      const fouling = teamLinesTonight(context.world, requireBasketball(context), about.team.id)
        .filter(({ line: tonight }) => tonight.pf >= MIN_FOULS)
        .sort((a, b) => b.line.pf - a.line.pf || a.player.lastName.localeCompare(b.player.lastName))
        .slice(0, COLUMNS);
      if (fouling.length === 0) fail(`Nobody on ${about.school.shortName} has ${MIN_FOULS} fouls yet`);
      return { about, columns: fouling.map(({ player, line: tonight }) => ({ headline: player.lastName, detail: `${tonight.pf} fouls` })) };
    }
    case 'nextHomeGame': {
      const { game, sides } = requireGame(context);
      const next = nextGameOf(context.world, game, sides.home.team.id, 'home') ?? fail(`The data has no later home game for ${sides.home.school.shortName}`);
      const opponent = resolveTeam(context.world, next.awayTeamId, next.seasonId) ?? fail('The next opponent is gone');
      return { about: sides.home, columns: [{ headline: `vs ${ranked(opponent, opponent.school.shortName)}`, detail: `Next home game  ·  ${dayOf(next.startsAt)}` }] };
    }
    case 'custom':
      return { columns: [{ headline: line.title, detail: line.subtitle }] };
  }
}

/** `A`, `A and B`, `A, B and C`. */
const spoken = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

function labelText(line: Line, context: BindContext): string {
  switch (line.kind) {
    case 'venue':
      return 'Venue';
    case 'commentators':
      return spoken(talentRows(line.talents, context).map(({ name }) => name));
    case 'reporting':
      return `${talentLabel([line.talent], context)} reporting`;
    case 'insights':
    case 'fouls':
      return `${context.game?.sides[line.side].school.shortName ?? line.side} ${line.kind}`;
    case 'officials':
      return 'Officials';
    case 'nextHomeGame':
      return 'Next home game';
    case 'custom':
      return line.title;
  }
}

export const scorebugSlider = defineGraphic({
  id: 'basketball-v2/scorebug-slider',
  scene: SCENES.scorebug_slider,
  params: Line,
})({
  name: 'Scorebug Slider',
  sport: 'basketball',
  layer: 'lower',
  demo: { kind: 'venue' },
  site: 'with-scorebug',
  label: (params, context) => `Slider · ${labelText(params, context)}`,
  // An insights cue keeps the kinds that held and the shots there were when it was cued, so on air its times count up
  // and stop at the basket that ends them, and the line never gains or loses an insight.
  pin(params, context) {
    if (params.kind !== 'insights' || context.live?.sport !== 'basketball' || !context.game || !isProgramOf(context.game.program, 'basketball')) return params;
    const holding = basketball.insights(context.game.program, context.live, params.side, context.now).map((insight) => insight.kind);
    return { ...params, asOf: context.live.shots.length, insights: params.insights.length ? params.insights : holding };
  },
  bind(params, context) {
    const { columns, about } = wordsOf(params, context);
    const { away, home } = requireGame(context).sides;
    const [upper, lower] = about ? [about, about] : [away, home];
    return {
      showsLogo: about !== undefined,
      logo: (about ?? home).brand.logo,
      upperPrimaryColor: upper.brand.primaryColor,
      lowerPrimaryColor: lower.brand.primaryColor,
      headlineColor: about ? glassColor(about.brand) : WHITE,
      columnMaxWidth: infoColumnWidth(columns, about !== undefined),
      column: columns.map(({ headline, detail }) => ({ headline, detail, shows: true })),
    };
  },
});
