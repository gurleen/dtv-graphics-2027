import { PlayerId, wrestling } from '@dtv/domain';
import { defineGraphic, FALLBACK_IMAGES } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { classYearName, fullName, playerOf, rankOf, SEPARATOR, seasonStatsOf } from './shared';

/** A wrestler's story in a column over the bout: who they are, their season, and what the operator writes. */
export const wrestlerBio = defineGraphic({
  id: 'wrestling-v2/wrestler-bio',
  scene: SCENES.wrestler_bio,
  params: z.object({
    player: PlayerId,
    /** Up to three lines (titles, honours, a storyline); each wraps onto two lines at most. */
    notes: z.array(z.string().min(1)).max(3).default([]),
  }),
})({
  name: 'Wrestler Bio',
  sport: 'wrestling',
  layer: 'lower',
  demo: { player: 'drexel-wr@2026-27/brooks-devin', notes: ['2025 EIWA runner-up', 'NCAA qualifier as a freshman'] },
  site: 'with-scorebug',
  label: (params, context) => `Bio · ${fullName(playerOf(context.world, params.player).player)}`,
  bind(params, context) {
    const { player, team } = playerOf(context.world, params.player);
    const season = seasonStatsOf(context.world, player.id);
    // The record stands large; the bonus wins (falls, tech falls, majors) one to a line beside it.
    const [record = '', ...bonus] = season && season.wins + season.losses > 0 ? wrestling.seasonLine(season) : [];
    const detail = [team.school.name, classYearName(player), player.weightClass ? `${player.weightClass} lbs` : ''].filter(Boolean).join(SEPARATOR);
    const [note1 = '', note2 = '', note3 = ''] = params.notes;
    const rank = rankOf(player);
    // Sidearm writes some hometowns with a closing period (MONTGOMERY, PA.); the line drops it.
    const hometown = (player.hometown ?? '').trim().replace(/\.$/, '');
    return {
      firstName: player.firstName,
      lastName: player.lastName,
      detail,
      rank,
      ranked: rank !== '',
      hometown,
      hometownShown: hometown !== '',
      record,
      seasonShown: record !== '',
      bonus: bonus.join('\n'),
      note1,
      note2,
      note3,
      shownNote1: note1 !== '',
      shownNote2: note2 !== '',
      shownNote3: note3 !== '',
      // The notes panel fits the notes written, and the column drops to keep standing on the scorebug.
      noteCount: params.notes.length,
      headshot: player.headshot ?? FALLBACK_IMAGES.headshot,
      teamLogo: team.brand.logo,
      teamPrimaryColor: team.brand.primaryColor,
      teamSecondaryColor: team.brand.secondaryColor,
    };
  },
});
