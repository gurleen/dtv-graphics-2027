import { type Player, sides as perSide, type Side, type TeamView } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { headshotOf, NO_STARTER_NUMBERS, ranked, requireGame, StarterNumbers, startersOf } from './shared';

const row = (player: Player, team: TeamView) => ({
  number: player.jersey,
  lastName: player.lastName,
  position: player.position,
  headshot: headshotOf(player, team),
});

const BLANK_NUMBERS = { away: [...NO_STARTER_NUMBERS], home: [...NO_STARTER_NUMBERS] };

const Numbers = perSide(StarterNumbers);

export const startingFive = defineGraphic({
  id: 'basketball-v2/starting-five',
  scene: SCENES.starting_five_lower_third,
  params: z.object({ numbers: Numbers.default(BLANK_NUMBERS) }),
})({
  name: 'Starting Five',
  sport: 'basketball',
  layer: 'lower',
  demo: {},
  site: 'with-scorebug',
  label: () => 'Starting five',
  bind(params, context) {
    const { sides } = requireGame(context);
    const starters = (side: Side) => startersOf(context, side, params.numbers[side]).map(({ player, team }) => row(player, team));
    const { away, home } = sides;
    return {
      step: 0,
      awaySchool: ranked(away),
      homeSchool: ranked(home),
      awayLogo: away.brand.logo,
      homeLogo: home.brand.logo,
      awayPrimaryColor: away.brand.primaryColor,
      homePrimaryColor: home.brand.primaryColor,
      awaySecondaryColor: away.brand.secondaryColor,
      homeSecondaryColor: home.brand.secondaryColor,
      awayPlayer: starters('away'),
      homePlayer: starters('home'),
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
  steps: { count: 2, values: (step) => ({ step }), transition: 'Away To Home' },
});
