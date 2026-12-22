/**
 * Builds one signed .riv per scene of every graphics package, for the renderer to load.
 *
 *   bun run riv:build                          every scene, into build/riv/<scene-stem>.riv
 *   bun scripts/build_riv.ts basketball_scorebug player_lower_third   only these
 *   bun run riv:build --force                  publish even the scenes that have not changed
 *   bun run riv:build --dry-run                list what would be published, and publish nothing
 *   bun run riv:build:app [stem...]            sign through `rive build`, which the allowance does not count
 *
 * Every publish counts against the Rive Workspace's monthly CLI allowance (50 on Free, and a
 * full build is one publish per scene), so a scene is published only when no build of its
 * current inputs exists (see riv_scenes.ts for the digest):
 *   1. build/riv/<stem>.riv is current by its stamp: nothing to do.
 *   2. R2 holds a build of the same inputs, from this or another machine: download it.
 *   3. Otherwise publish, then upload the new build to R2 for other machines (`bun run riv:pull`).
 * A scene with a .riv but no stamp yet (built before stamps) takes one without publishing when
 * its .riv is newer than every one of its inputs.
 *
 * `riv:build:app` (`--app`) is for when the allowance is spent. `rive build` signs the same .riv on
 * its way to a phone app; this takes the .riv and stops there. Everything else, from skipping
 * unchanged scenes to sharing, is the same.
 *
 * A browser loads only a signed .riv: an unsigned one never settles its load promise and
 * logs nothing. So every scene goes through `rive --publish`, which needs `rive login`.
 * Each scene is staged as a project of its own, so its .riv holds one artboard and the
 * assets, not all seventeen scenes. Uploading needs wrangler logged in to the DTV account;
 * when it is not, the build still succeeds and says so.
 */

import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { download, isCurrent, isShared, OUT, output, ROOT, type Scene, scenes, stamp, stampFile, upload } from './riv_scenes';

const STAGING = join(ROOT, 'build/riv-src');

// The Rive CLI dies by a signal (SIGABRT, SIGTRAP, SIGSEGV) on about 1 run in 20 with no
// message, and a pause between runs does not change the rate. A run that dies by a signal
// runs again; one that exits with an error code (not logged in, too many publishes) failed
// for a reason and does not.
const ATTEMPTS = 3;

async function run(command: readonly string[]): Promise<void> {
  let failure = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const child = Bun.spawn([...command], { cwd: ROOT, stdout: 'inherit', stderr: 'inherit' });
    const exitCode = await child.exited;
    if (exitCode === 0) return;
    failure = child.signalCode ? String(child.signalCode) : `exit code ${exitCode}`;
    if (!child.signalCode) break;
    if (attempt < ATTEMPTS) console.warn(`\`${command.join(' ')}\` died with ${failure}; retrying (${attempt + 1} of ${ATTEMPTS})`);
  }
  throw new Error(`\`${command.join(' ')}\` failed (${failure}). If it says you are signed out, run \`rive login\`.`);
}

/**
 * Signs a staged project through `rive build`. With no RIVE_ROOT the command always exits 1 once the
 * .riv is written, as it cannot package the app, so the .riv is what tells success from failure: the
 * stage starts empty and the CLI writes no file when signing fails.
 */
async function signThroughApp(stage: string, riv: string): Promise<void> {
  const { RIVE_ROOT: _, ...env } = process.env;
  let log = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await rm(riv, { force: true });
    const child = Bun.spawn(['rive', 'build', relative(ROOT, stage), '--android'], { cwd: ROOT, env, stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    log = stdout + stderr;
    if (!child.signalCode) {
      if (await Bun.file(riv).exists()) {
        for (const line of log.split('\n')) if (/watermarked:/.test(line)) console.warn(line);
        return;
      }
      break;
    }
    if (attempt < ATTEMPTS) console.warn(`\`rive build\` died with ${child.signalCode}; retrying (${attempt + 1} of ${ATTEMPTS})`);
  }
  throw new Error(`\`rive build ${relative(ROOT, stage)} --android\` signed nothing. If it says you are signed out, run \`rive login\`.\n${log}`);
}

async function publish(scene: Scene): Promise<void> {
  const stage = join(STAGING, scene.stem);
  await rm(stage, { recursive: true, force: true });
  for (const file of scene.files) {
    await mkdir(join(stage, dirname(file)), { recursive: true });
    await cp(join(ROOT, file), join(stage, file));
  }
  await cp(join(ROOT, 'assets'), join(stage, 'assets'), { recursive: true });
  await writeFile(join(stage, 'rive.yaml'), scene.config);
  const riv = join(stage, 'build', `${scene.stem}.riv`);
  if (app) await signThroughApp(stage, riv);
  else await run(['rive', relative(ROOT, stage), '--publish', '--quiet']);
  await cp(riv, join(OUT, `${scene.stem}.riv`));
  await stamp(scene);
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const dryRun = args.includes('--dry-run');
const app = args.includes('--app');
const selected = await scenes(args.filter((arg) => !arg.startsWith('--')));

await mkdir(OUT, { recursive: true });
let unchanged = 0;
const published: Scene[] = [];
for (const scene of selected) {
  const riv = output(scene);
  if (!force) {
    if (await isCurrent(scene)) {
      unchanged++;
      continue;
    }
    if ((await riv.exists()) && !(await stampFile(scene).exists()) && riv.lastModified > scene.newestInput) {
      if (!dryRun) await stamp(scene);
      console.log(`build/riv/${scene.stem}.riv is newer than its inputs; stamped without publishing`);
      unchanged++;
      continue;
    }
    if (dryRun ? await isShared(scene) : await download(scene)) {
      console.log(`build/riv/${scene.stem}.riv ${dryRun ? 'would be ' : ''}downloaded from R2, built elsewhere`);
      continue;
    }
  }
  if (dryRun) {
    console.log(`would publish ${scene.stem}`);
    continue;
  }
  await publish(scene);
  published.push(scene);
  console.log(`build/riv/${scene.stem}.riv ${(output(scene).size / 1024).toFixed(0)} KB`);
}
if (unchanged) console.log(`${unchanged} unchanged scene${unchanged === 1 ? '' : 's'} not published (\`--force\` publishes them)`);

// Share what was just published, so no other machine publishes it again.
for (const scene of published) {
  try {
    if (!(await isShared(scene))) upload(scene);
    console.log(`shared ${scene.stem} to R2`);
  } catch (error) {
    console.warn(`${(error as Error).message}\nThe build is fine locally; \`bun run riv:share\` uploads it later.`);
    break;
  }
}
