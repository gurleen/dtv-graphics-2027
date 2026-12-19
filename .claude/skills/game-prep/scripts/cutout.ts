/**
 * bun .claude/skills/game-prep/scripts/cutout.ts <dir of .png> <out dir>
 *
 * Removes headshot backgrounds with Cloudflare image transformations (`segment=foreground`). Transformations
 * cannot fetch from the schools' sites (they refuse Cloudflare's fetcher with 403), so each original goes to
 * a temporary `_staging/` prefix of the `dtv-images` bucket (served at images.dragonstv.io, where
 * transformations are on), comes back as a transparent PNG at full size, and the staging copy is deleted.
 * Nothing touches the `dtv-headshots` bucket; push the cut-outs with `bun run headshots:push` after review.
 *
 * Staging goes through `bunx wrangler r2 object`, so it uses wrangler's login: it must be the DTV account
 * (5d1327e34a50e7f692ce2c587f35be93; check with `bunx wrangler whoami`). A CLOUDFLARE_API_TOKEN with R2 edit on
 * that account, if set, takes the login's place. The transformation URL is public and needs no credentials.
 */

import { Glob } from 'bun';
import { mkdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const ACCOUNT = '5d1327e34a50e7f692ce2c587f35be93';
const BUCKET = 'dtv-images';
const HOST = 'https://images.dragonstv.io';

const [inDir, outDir] = process.argv.slice(2).map((path) => resolve(path));
if (!inDir || !outDir) throw new Error('usage: cutout.ts <dir of .png> <out dir>');
mkdirSync(outDir, { recursive: true });

const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT };
const wrangler = (...args: string[]) => {
  const run = Bun.spawnSync(['bunx', 'wrangler', 'r2', 'object', ...args, '--remote'], { env, stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`wrangler r2 object ${args.join(' ')}:\n${run.stderr}`);
};

const run = crypto.randomUUID().slice(0, 8);
const files = [...new Glob('*.png').scanSync(inDir)].sort((a, b) => parseInt(a) - parseInt(b));
let failed = 0;
for (const file of files) {
  const key = `_staging/${run}/${file}`;
  wrangler('put', `${BUCKET}/${key}`, '--file', join(inDir, file), '--content-type', 'image/png');
  try {
    const response = await fetch(`${HOST}/cdn-cgi/image/segment=foreground,format=png/${key}`);
    if (!response.ok || response.headers.get('content-type') !== 'image/png') {
      throw new Error(`${response.status} ${response.headers.get('content-type')}: ${(await response.text()).slice(0, 200)}`);
    }
    await Bun.write(join(outDir, file), await response.arrayBuffer());
    const alpha = Bun.spawnSync(['sips', '-g', 'hasAlpha', join(outDir, file)]).stdout.toString().includes('yes');
    console.log(`${alpha ? 'cut' : 'NO ALPHA'}  ${basename(file)}`);
    if (!alpha) failed++;
  } catch (error) {
    failed++;
    console.log(`FAIL ${file}: ${(error as Error).message}`);
  } finally {
    wrangler('delete', `${BUCKET}/${key}`);
  }
}
console.log(failed ? `${failed} of ${files.length} failed` : `all ${files.length} cut out to ${outDir}`);
process.exit(failed ? 1 : 0);
