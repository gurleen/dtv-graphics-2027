/**
 * bun .claude/skills/game-prep/scripts/official.ts <team id> <sidearm roster url> [season]
 *
 * Reads a school's official (Sidearm) roster and coaches pages and compares them with the team-season's
 * players in data/db/dtv.sqlite: jerseys missing on either side, names that differ, positions and classes
 * that differ. Then lists the staff table rows (name, title) found on the coaches page, with the staff the
 * DB already has. Read-only.
 *
 *   bun .claude/skills/game-prep/scripts/official.ts saint-josephs-mbb https://sjuhawks.com/sports/mens-basketball/roster
 */

import { Database } from 'bun:sqlite';
import { dbLocation } from '../../../../packages/db/src/index';

const [teamId, rosterUrl, season = '2026-27'] = process.argv.slice(2);
if (!teamId || !rosterUrl) throw new Error('usage: official.ts <team id> <sidearm roster url> [season]');

const get = async (url: string) => {
  const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
};
const decode = (text: string) =>
  text.replaceAll('&amp;', '&').replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replace(/\s+/g, ' ').trim();
const cells = (row: string) =>
  row
    .split(/<\/t[dh]>/)
    .map((cell) => decode(cell.replace(/<[^>]+>/g, ' ')))
    .filter(Boolean);

type Official = { jersey: string; name: string; position: string; year: string };

/** Classic Sidearm list (sjuhawks.com) and the newer card list (drexeldragons.com). */
function players(html: string): Official[] {
  if (html.includes('<li class="sidearm-roster-player')) {
    return html
      .split('<li class="sidearm-roster-player')
      .slice(1)
      .flatMap((row) => {
        const jersey = /sidearm-roster-player-jersey-number">\s*(\d+)/.exec(row)?.[1];
        const name = /aria-label="([^"]+?) - View Full Bio"/.exec(row)?.[1];
        if (!jersey || !name) return [];
        const position = /hide-on-medium">\s*([^<]+?)\s*</.exec(row)?.[1] ?? '';
        const year = /academic-year hide-on-large">([^<]+)</.exec(row)?.[1] ?? '';
        return [{ jersey, name: decode(name), position, year }];
      });
  }
  const seen = new Set<string>();
  return html
    .split('data-test-id="s-person-card-list__root"')
    .slice(1)
    .flatMap((card) => {
      const label = /aria-label="([^"]+?) jersey number (\S+) full bio"/.exec(card);
      if (!label || seen.has(label[2]!)) return [];
      seen.add(label[2]!);
      const text = decode(card.replace(/<[^>]+>/g, '|')).replace(/(\| ?)+/g, '|');
      const position = /\|Position\|([^|]+)/.exec(text)?.[1]?.trim() ?? '';
      const year = /\|Academic Year\|([^|]+)/.exec(text)?.[1]?.trim() ?? '';
      return [{ jersey: label[2]!, name: decode(label[1]!), position, year }];
    });
}

/** Table rows on the coaches page whose title names a staff role. */
function staffRows(html: string): string[][] {
  const role = /Coach|Director|Trainer|Manager|Coordinator|Strength|Operations|Video/i;
  return html
    .split('<tr')
    .slice(1)
    .map((row) => cells(row.slice(row.indexOf('>') + 1)))
    .filter((row) => row.length >= 2 && role.test(row[1]!) && !/@/.test(row[0]!))
    .map((row) => row.slice(0, 2));
}

const db = new Database(dbLocation().path, { readonly: true });
const rows = db
  .query<{ doc: string }, [string, string]>('select doc from players where team_id = ? and season_id = ?')
  .all(teamId, season)
  .map((row) => JSON.parse(row.doc) as { id: string; jersey: string; firstName: string | null; lastName: string; position: string | null; classYear: string | null });
const ours = new Map(rows.map((player) => [player.jersey, player]));

const official = players(await get(rosterUrl));
console.log(`${teamId}@${season}: ${rows.length} players in the DB, ${official.length} on ${rosterUrl}`);
for (const player of official) {
  const mine = ours.get(player.jersey);
  if (!mine) {
    console.log(`  MISSING in DB  #${player.jersey} ${player.name} ${player.position} ${player.year}`);
    continue;
  }
  ours.delete(player.jersey);
  const name = `${mine.firstName ?? ''} ${mine.lastName}`.trim();
  const notes = [
    name !== player.name ? `name "${name}" vs "${player.name}"` : '',
    `position ${mine.position} vs ${player.position}`,
    `class ${mine.classYear} vs ${player.year}`,
  ];
  console.log(`  #${player.jersey.padEnd(3)} ${mine.id.padEnd(46)} ${notes.filter(Boolean).join(' · ')}`);
}
for (const extra of ours.values()) console.log(`  NOT on the official roster  #${extra.jersey} ${extra.id}`);

const coachesUrl = rosterUrl.replace(/\/roster\/?$/, '/coaches');
const staff = staffRows(await get(coachesUrl).catch(() => ''));
const inDb = db
  .query<{ doc: string }, [string, string]>('select doc from staff where team_id = ? and season_id = ?')
  .all(teamId, season)
  .map((row) => JSON.parse(row.doc) as { firstName: string; lastName: string; title: string; detail: string });
console.log(`\nstaff on ${coachesUrl} (${staff.length}; empty means read the page by hand):`);
for (const [name, title] of staff) console.log(`  ${name} — ${title}`);
console.log(`staff in the DB (${inDb.length}):`);
for (const person of inDb) console.log(`  ${person.firstName} ${person.lastName} — ${person.title}${person.detail ? ` (${person.detail})` : ''}`);
