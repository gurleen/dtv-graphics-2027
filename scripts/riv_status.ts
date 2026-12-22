/**
 * Says whether every scene's build/riv/<stem>.riv is the build of its current inputs, by the same
 * digest riv:build uses (see riv_scenes.ts). Read-only and offline; exits 1 when one is not.
 *
 *   bun scripts/riv_status.ts [stem...]
 */

import { isCurrent, output, scenes } from './riv_scenes';

const selected = await scenes(process.argv.slice(2));
const missing: string[] = [];
const stale: string[] = [];
for (const scene of selected) {
  if (!(await output(scene).exists())) missing.push(scene.stem);
  else if (!(await isCurrent(scene))) stale.push(scene.stem);
}
if (missing.length || stale.length) {
  const parts = [missing.length && `missing: ${missing.join(' ')}`, stale.length && `stale: ${stale.join(' ')}`].filter(Boolean);
  console.log(`build/riv ${parts.join('; ')}; run bun run riv:build`);
  process.exit(1);
}
console.log(`build/riv has a current build of all ${selected.length} scenes`);
