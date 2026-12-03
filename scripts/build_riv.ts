/**
 * Builds one signed .riv per scene of every graphics package, for the renderer to load.
 *
 *   bun run riv:build                          every scene, into build/riv/<scene-stem>.riv
 *   bun scripts/build_riv.ts basketball_scorebug player_lower_third   only these
 *
 * A browser loads only a signed .riv: an unsigned one never settles its load promise and
 * logs nothing. So every scene goes through `rive --publish`, which needs `rive login`.
 * Each scene is staged as a project of its own, so its .riv holds one artboard and the
 * assets, not all seventeen scenes.
 */

import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
/** The packages whose scenes the renderer plays. A stem is unique across them, as `build/riv/<stem>.riv` holds them all. */
const PACKAGES = ['graphics/basketball-v2', 'graphics/wrestling-v2'];
const STAGING = join(ROOT, 'build/riv-src');
const OUT = join(ROOT, 'build/riv');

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

const stemOf = (file: string) => file.replace(/\.rml$/, '');

const scenes = (
  await Promise.all(
    PACKAGES.map(async (dir) =>
      Promise.all(
        (await readdir(join(ROOT, dir)))
          .filter((entry) => entry.endsWith('.rml'))
          .sort()
          .map(async (file) => {
            const artboard = /<Artboard name="([^"]+)"/.exec(await Bun.file(join(ROOT, dir, file)).text())?.[1];
            if (!artboard) throw new Error(`${dir}/${file} has no <Artboard name="...">`);
            return { dir, file, artboard };
          }),
      ),
    ),
  )
).flat();
const wanted = process.argv.slice(2);
const unknown = wanted.filter((stem) => !scenes.some((scene) => stemOf(scene.file) === stem));
if (unknown.length) {
  console.error(`No scene named ${unknown.join(', ')}. Scenes: ${scenes.map((scene) => stemOf(scene.file)).join(', ')}`);
  process.exit(1);
}
const selected = wanted.length ? scenes.filter((scene) => wanted.includes(stemOf(scene.file))) : scenes;

// A publish is watermarked until the project is bound to a Rive file, so each staged project
// carries the repository's `push:` binding.
const rootConfig = await Bun.file(join(ROOT, 'rive.yaml')).text();
const pushBinding = rootConfig.match(/^push:\n(?:[ \t]+.*\n?)*/m)?.[0] ?? '';
if (!pushBinding) console.warn('rive.yaml has no `push:` binding; every .riv will be watermarked.');

await mkdir(OUT, { recursive: true });
for (const scene of selected) {
  const stem = stemOf(scene.file);
  const stage = join(STAGING, stem);
  await rm(stage, { recursive: true, force: true });
  // A scene names its scripts by their path in the repository, so each is staged at that path. Every script of
  // the scene's package goes along, as an unused one only has to build, and so does one it names from another
  // package (a wrestling scene uses basketball's record separator).
  const source = await Bun.file(join(ROOT, scene.dir, scene.file)).text();
  const own = (await readdir(join(ROOT, scene.dir))).filter((entry) => entry.endsWith('.luau') && !entry.endsWith('.test.luau')).map((entry) => join(scene.dir, entry));
  const named = [...source.matchAll(/<ScriptAsset [^>]*file="([^"]+)"/g)].map((match) => match[1]!);
  for (const file of new Set([join(scene.dir, scene.file), ...own, ...named])) {
    await mkdir(join(stage, dirname(file)), { recursive: true });
    await cp(join(ROOT, file), join(stage, file));
  }
  await cp(join(ROOT, 'assets'), join(stage, 'assets'), { recursive: true });
  await writeFile(join(stage, 'rive.yaml'), `name: ${stem}\nmain: ${scene.artboard}\n${pushBinding}`);

  await run(['rive', relative(ROOT, stage), '--publish', '--quiet']);
  await cp(join(stage, 'build', `${stem}.riv`), join(OUT, `${stem}.riv`));
  const size = Bun.file(join(OUT, `${stem}.riv`)).size;
  console.log(`build/riv/${stem}.riv ${(size / 1024).toFixed(0)} KB`);
}
