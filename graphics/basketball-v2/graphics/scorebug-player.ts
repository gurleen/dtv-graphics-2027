import { basketball, type Player, PlayerId } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { NUMBER_GAP, playerFactWidth } from '../slider_fit';
import { classYearName, fail, fullName, glassColor, headshotOf, lineTonight, playerOf, requireBasketball, seasonStatsOf, statKey } from './shared';

const { PLAYER_GAME_STATS, PLAYER_SEASON_STATS, positionName } = basketball;

const FACTS = 4;

const Line = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('bio') }),
  z.object({ kind: z.literal('game'), stats: z.array(statKey(PLAYER_GAME_STATS)).min(1).max(FACTS).default(['pts', 'reb', 'ast', 'threes']) }),
  z.object({ kind: z.literal('season'), stats: z.array(statKey(PLAYER_SEASON_STATS)).min(1).max(FACTS).default(['ppg', 'rpg', 'apg', 'fgPct']) }),
]);
type Line = z.output<typeof Line>;

/** `6-4` as `6'4"`. */
const feetAndInches = (height: string) => `${height.replace('-', "'")}"`;

/** What the roster lists of the player. Position and class stand under the name. */
const bioOf = ({ height, weight, hometown }: Player) => [
  ...(height ? [{ value: feetAndInches(height), label: 'Height' }] : []),
  ...(weight ? [{ value: `${weight} lbs`, label: 'Weight' }] : []),
  ...(hometown ? [{ value: hometown, label: 'Hometown' }] : []),
];

function factsOf(player: Player, line: Line, context: BindContext): { value: string; label: string }[] {
  switch (line.kind) {
    case 'bio': {
      const facts = bioOf(player);
      return facts.length > 0 ? facts : fail(`The roster has no height, weight or hometown for ${fullName(player)}`);
    }
    case 'game': {
      const tonight = lineTonight(requireBasketball(context), player.id) ?? fail('The game has no box score yet');
      return line.stats.map((key) => ({ value: PLAYER_GAME_STATS[key].value(tonight), label: PLAYER_GAME_STATS[key].label }));
    }
    case 'season': {
      const season = seasonStatsOf(context.world, player.id) ?? fail(`${fullName(player)} has no season stats`);
      return line.stats.map((key) => ({ value: PLAYER_SEASON_STATS[key].value(season), label: PLAYER_SEASON_STATS[key].label }));
    }
  }
}

const LABELS = { bio: 'bio', game: 'tonight', season: 'season' } as const satisfies Record<Line['kind'], string>;

export const scorebugPlayer = defineGraphic({
  id: 'basketball-v2/scorebug-player',
  scene: SCENES.scorebug_player,
  params: z.object({ player: PlayerId, line: Line.default({ kind: 'bio' }) }),
})({
  name: 'Scorebug Player',
  sport: 'basketball',
  layer: 'lower',
  demo: { player: 'drexel-mbb@2026-27/reed-josh', line: { kind: 'game' } },
  site: 'with-scorebug',
  label: (params, context) => `Slider · ${fullName(playerOf(context.world, params.player).player)} ${LABELS[params.line.kind]}`,
  bind(params, context) {
    const { player, team } = playerOf(context.world, params.player);
    const facts = factsOf(player, params.line, context);
    const name = {
      firstName: player.firstName,
      lastName: player.lastName,
      jerseyNumber: player.jersey,
      detail: [positionName(player.position), classYearName(player)].filter(Boolean).join(NUMBER_GAP) || team.school.shortName,
    };
    return {
      ...name,
      headshot: headshotOf(player, team),
      teamLogo: team.brand.logo,
      teamPrimaryColor: team.brand.primaryColor,
      factColor: glassColor(team.brand),
      factMaxWidth: playerFactWidth(name, facts),
      fact: facts.map((fact) => ({ ...fact, shows: true })),
    };
  },
});
