/**
 * Writes to data/db/dtv.sqlite through the server's own store, so every write is journaled and
 * checked exactly as the controller's would be. Refuses while another process (the server) has the file open.
 *
 *   bun .claude/skills/game-prep/scripts/store.ts load <mbb|wbb> [season]
 *       backs up, then runs the data page's Load… (sportsdataverse: records, stats, rosters, home games)
 *   bun .claude/skills/game-prep/scripts/store.ts apply <batch.json> [--import]
 *       applies { edits: [...] } (staff rows, player fixes, a show); every show cue is checked against
 *       the graphics registry first. --import marks it an import (put with onExisting) instead of a manual edit.
 */

import { backup, dbLocation, migrate, openDb } from '../../../../packages/db/src/index';
import { GRAPHICS, parseCue } from '../../../../packages/graphics/src/index';
import { createStore, systemClock } from '../../../../apps/server/src/store';

const [command, arg, ...flags] = process.argv.slice(2);
const { path, backups } = dbLocation();

const holders = Bun.spawnSync(['lsof', '-t', path], { stdout: 'pipe' }).stdout.toString().trim();
if (holders) throw new Error(`${path} is open in process ${holders}; stop the server first`);

const db = openDb(path);
migrate(db, { backupDir: backups });
console.log(`backup: ${backup(db, backups, 'manual')}`);
const store = createStore({ db, registry: GRAPHICS, clock: systemClock, backupDir: backups });

try {
  if (command === 'load') {
    if (arg !== 'mbb' && arg !== 'wbb') throw new Error('usage: store.ts load <mbb|wbb> [season]');
    const season = flags[0] ?? '2026-27';
    const result = await store.loadSportsdataverse('claude', { program: arg, season: season as never });
    if (!result.ok) throw new Error(`load refused: ${JSON.stringify(result)}`);
    const { revision, inserted, updated, deleted, skipped, warnings, summary, ms } = result.report;
    console.log(JSON.stringify({ revision, inserted, updated, deleted, skipped, summary, ms }, null, 1));
    for (const warning of warnings) console.log(`warning: ${JSON.stringify(warning)}`);
  } else if (command === 'apply') {
    if (!arg) throw new Error('usage: store.ts apply <batch.json> [--import]');
    const { edits } = (await Bun.file(arg).json()) as { edits: { op: string; kind: string; value: { rundown?: unknown[] } }[] };
    for (const edit of edits) {
      if (edit.kind !== 'show' || !edit.value.rundown) continue;
      edit.value.rundown = edit.value.rundown.map((cue) => {
        const checked = parseCue(cue as never);
        if (!checked.ok) throw new Error(`cue ${JSON.stringify(cue)}: ${checked.error}`);
        return checked.cue;
      });
    }
    const batch = flags.includes('--import') ? { origin: 'import', edits } : { origin: 'manual', basis: store.world().revision, edits };
    const result = store.applyEdits('claude', batch as never);
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } else {
    throw new Error('usage: store.ts load <mbb|wbb> [season] | apply <batch.json> [--import]');
  }
} finally {
  store.close();
}
