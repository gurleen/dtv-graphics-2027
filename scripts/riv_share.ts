/**
 * Moves signed scene builds between machines through R2, so a machine that is not logged in to Rive
 * (the show machine) plays the builds made on another, and no build is published twice.
 *
 *   bun run riv:pull     download the build of every scene whose build/riv/<stem>.riv is not current
 *   bun run riv:share    upload every current local build that R2 does not hold yet
 *   either one takes scene stems to act on only those
 *
 * A build is keyed by its scene's digest (see riv_scenes.ts), so pull takes exactly the builds that
 * match this checkout's scenes. Pull the code first: a scene changed in a commit this machine has not
 * pulled has no build under the old digest. pull needs no login, as it reads the bucket's public URL;
 * share needs wrangler logged in to the DTV account. `riv:build` shares what it publishes by itself.
 */

import { download, isCurrent, isShared, scenes, upload } from './riv_scenes';

const [command, ...stems] = process.argv.slice(2);
if (command !== 'pull' && command !== 'share') {
  console.error('usage: bun scripts/riv_share.ts pull|share [stem...]');
  process.exit(1);
}
const selected = await scenes(stems);

if (command === 'pull') {
  let current = 0;
  const missing: string[] = [];
  for (const scene of selected) {
    if (await isCurrent(scene)) current++;
    else if (await download(scene)) console.log(`build/riv/${scene.stem}.riv downloaded`);
    else missing.push(scene.stem);
  }
  console.log(`${current} already current`);
  if (missing.length) {
    console.error(
      `R2 has no build of ${missing.length} scene${missing.length === 1 ? '' : 's'} as this checkout has them: ${missing.join(', ')}\n` +
        'Pull the latest code and try again, or on a machine logged in to Rive run: bun scripts/build_riv.ts ' +
        missing.join(' '),
    );
    process.exit(1);
  }
} else {
  let shared = 0;
  const stale: string[] = [];
  for (const scene of selected) {
    if (!(await isCurrent(scene))) stale.push(scene.stem);
    else if (await isShared(scene)) shared++;
    else {
      upload(scene);
      console.log(`shared ${scene.stem}`);
    }
  }
  console.log(`${shared} already in R2`);
  if (stale.length) console.warn(`not current here, so not shared: ${stale.join(', ')} (bun run riv:build)`);
}
