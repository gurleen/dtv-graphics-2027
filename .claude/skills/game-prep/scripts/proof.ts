/**
 * bun .claude/skills/game-prep/scripts/proof.ts <game id>
 *
 * Proves a show's rundown binds against the real data: copies data/db/dtv.sqlite to a temp file,
 * activates the game there, cues every rundown entry to a preview bus and reads the bound frame back,
 * exactly as /renderer would get it. Prints one line per cue with a few of its values, or its bind error.
 * The real DB is only read.
 */

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dbLocation, openDb } from '../../../../packages/db/src/index';
import { GRAPHICS } from '../../../../packages/graphics/src/index';
import { createStore, systemClock } from '../../../../apps/server/src/store';

const game = process.argv[2];
if (!game) throw new Error('usage: proof.ts <game id>');

const dir = mkdtempSync(join(tmpdir(), 'game-prep-proof-'));
const copy = join(dir, 'dtv.sqlite');
const source = openDb(dbLocation().path);
source.sqlite.run(`VACUUM INTO '${copy}'`);
source.sqlite.close();

const store = createStore({ db: openDb(copy), registry: GRAPHICS, clock: systemClock, backupDir: join(dir, 'backups') });
const show = store.world().get('show', game as never) as { rundown: { id: string; graphic: string; note: string }[] } | undefined;
if (!show) throw new Error(`no show for ${game}`);

let n = 0;
const send = (command: object) => {
  const result = store.command('proof', { id: crypto.randomUUID() as never, command: command as never });
  if (!result.ok) throw new Error(`${JSON.stringify(command)}: ${result.reason}`);
};
send({ type: 'activate', game });

let failed = 0;
for (const cue of show.rundown) {
  send({ type: 'cue', operator: 'proof', ref: { kind: 'rundown', cue: cue.id } });
  const controller = new AbortController();
  const stream = store.watchOutput({ kind: 'preview', operator: 'proof' as never }, controller.signal);
  const frame = (await stream.next()).value!;
  controller.abort();
  const layer = frame.layers.find((l) => l.graphic === cue.graphic);
  n++;
  if (!layer || layer.error) {
    failed++;
    console.log(`FAIL ${n}. ${cue.graphic}: ${layer?.error ?? 'not on the preview bus'}`);
  } else {
    const sample = Object.entries(layer.values)
      .filter(([, value]) => typeof value === 'string' && value && !String(value).startsWith('#') && !String(value).includes('/'))
      .slice(0, 6)
      .map(([key, value]) => `${key}=${value}`)
      .join(' | ');
    console.log(`ok   ${n}. ${cue.graphic.replace('basketball-v2/', '')}: ${sample}`);
  }
  send({ type: 'uncue', operator: 'proof', layer: layer?.layer ?? 'lower' });
}
store.close();
console.log(failed ? `${failed} of ${n} cues failed to bind` : `all ${n} cues bind`);
process.exit(failed ? 1 : 0);
