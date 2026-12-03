/**
 * bun .claude/skills/game-prep/scripts/espn.ts <mbb|wbb> <espn id>... [--season=2027]
 *
 * For each team (ESPN id = School.espnId: Drexel 2182, Saint Joseph's 2603): the games played, the next
 * three, and the starters of its last two games, from ESPN's public site API. Use the starters for a
 * projected starting five, and the next game for the press conference's next-game override.
 * `--season` is the season's end year.
 */

const args = process.argv.slice(2);
const program = args[0];
if (program !== 'mbb' && program !== 'wbb') throw new Error('usage: espn.ts <mbb|wbb> <espn id>... [--season=2027]');
const season = args.find((arg) => arg.startsWith('--season='))?.slice(9) ?? '2027';
const ids = args.slice(1).filter((arg) => !arg.startsWith('--'));
const league = program === 'mbb' ? 'mens-college-basketball' : 'womens-college-basketball';
const base = `https://site.api.espn.com/apis/site/v2/sports/basketball/${league}`;

const get = async (url: string) => {
  const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json() as Promise<any>;
};
const local = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });

for (const id of ids) {
  const { events } = await get(`${base}/teams/${id}/schedule?season=${season}`);
  const done = events.filter((event: any) => event.competitions[0].status.type.completed);
  const next = events.filter((event: any) => !event.competitions[0].status.type.completed).slice(0, 3);
  console.log(`== ${id}`);
  for (const event of done) {
    const competitors = event.competitions[0].competitors.map((c: any) => `${c.team.abbreviation} ${c.score?.displayValue ?? ''}`).join(' - ');
    console.log(`  played ${local(event.date)}  ${event.shortName}  ${competitors}`);
  }
  for (const event of next) console.log(`  next   ${local(event.date)}  ${event.shortName}`);
  for (const event of done.slice(-2)) {
    const summary = await get(`${base}/summary?event=${event.id}`);
    const team = summary.boxscore.players.find((side: any) => side.team.id === id);
    const starters = (team?.statistics[0]?.athletes ?? []).filter((a: any) => a.starter).map((a: any) => `#${a.athlete.jersey} ${a.athlete.shortName}`);
    console.log(`  starters ${event.shortName}: ${starters.join(', ')}`);
  }
}
