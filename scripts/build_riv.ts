/**
 * Builds one signed .riv per scene of every graphics package, for the renderer to load.
 *
 *   bun run riv:build                          every scene, into build/riv/<scene-stem>.riv
 *   bun scripts/build_riv.ts basketball_scorebug player_lower_third   only these
 *   bun run riv:build --force                  publish even the scenes that have not changed
 *   bun run riv:build --dry-run                list what would be published, and publish nothing
 *
 * Every publish counts against the Rive Workspace's monthly CLI allowance (50 on Free, and a
 * full build is one publish per scene), so a scene whose inputs have not changed since its last
 * publish is skipped. Its inputs are the files staged for it (less the assets it does not name),
 * the staged rive.yaml and the CLI's version; their hash sits in build/riv-stamps/<stem>.sha256.
 * A scene with a .riv but no stamp yet (built before stamps) takes one without publishing when
 * its .riv is newer than every one of its inputs.
 *
 * A browser loads only a signed .riv: an unsigned one never settles its load promise and
 * logs nothing. So every scene goes through `rive --publish`, which needs `rive login`.
 * Each scene is staged as a project of its own, so its .riv holds one artboard and the
 * assets, not all seventeen scenes.
 */

import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
/** The packages whose scenes the renderer plays. A stem is unique across them, as `build/riv/<stem>.riv` holds them all. */
const PACKAGES = ['graphics/basketball-v2', 'graphics/wrestling-v2'];
const STAGING = join(ROOT, 'build/riv-src');
const OUT = join(ROOT, 'build/riv');
const STAMPS = join(ROOT, 'build/riv-stamps');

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
const args = process.argv.slice(2);
const force = args.includes('--force');
const dryRun = args.includes('--dry-run');
const wanted = args.filter((arg) => !arg.startsWith('--'));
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

// A new CLI may sign differently, so its version is part of every scene's hash.
const cliVersion = (await new Response(Bun.spawn(['rive', '--version'], { stdout: 'pipe' }).stdout).text()).trim();

await mkdir(OUT, { recursive: true });
await mkdir(STAMPS, { recursive: true });
let skipped = 0;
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
  const files = [...new Set([join(scene.dir, scene.file), ...own, ...named])];
  const config = `name: ${stem}\nmain: ${scene.artboard}\n${pushBinding}`;

  // The whole assets folder is staged, but only the assets a scene or its scripts name go into its hash,
  // so a new logo for one scene does not publish all of them again.
  const texts = await Promise.all(files.map((file) => Bun.file(join(ROOT, file)).text()));
  const assets = [...new Set(texts.flatMap((text) => [...text.matchAll(/["'](assets\/[^"']+)["']/g)].map((match) => match[1]!)))].sort();
  const hash = createHash('sha256').update(`${cliVersion}\n${config}`);
  let newestInput = 0;
  for (const file of [...files.sort(), ...assets]) {
    const input = Bun.file(join(ROOT, file));
    const exists = await input.exists();
    if (exists) newestInput = Math.max(newestInput, input.lastModified);
    hash.update(`\0${file}\0`).update(new Uint8Array(exists ? await input.arrayBuffer() : new ArrayBuffer(0)));
  }
  const digest = hash.digest('hex');
  const stamp = Bun.file(join(STAMPS, `${stem}.sha256`));
  const output = Bun.file(join(OUT, `${stem}.riv`));
  if (!force && (await output.exists())) {
    if (await stamp.exists()) {
      if ((await stamp.text()).trim() === digest) {
        skipped++;
        continue;
      }
    } else if (output.lastModified > newestInput) {
      if (!dryRun) await writeFile(join(STAMPS, `${stem}.sha256`), `${digest}\n`);
      console.log(`build/riv/${stem}.riv is newer than its inputs; stamped without publishing`);
      skipped++;
      continue;
    }
  }
  if (dryRun) {
    console.log(`would publish ${stem}`);
    continue;
  }

  for (const file of files) {
    await mkdir(join(stage, dirname(file)), { recursive: true });
    await cp(join(ROOT, file), join(stage, file));
  }
  await cp(join(ROOT, 'assets'), join(stage, 'assets'), { recursive: true });
  await writeFile(join(stage, 'rive.yaml'), config);

  await run(['rive', relative(ROOT, stage), '--publish', '--quiet']);
  await cp(join(stage, 'build', `${stem}.riv`), join(OUT, `${stem}.riv`));
  const size = Bun.file(join(OUT, `${stem}.riv`)).size;
  await writeFile(join(STAMPS, `${stem}.sha256`), `${digest}\n`);
  console.log(`build/riv/${stem}.riv ${(size / 1024).toFixed(0)} KB`);
}
if (skipped) console.log(`${skipped} unchanged scene${skipped === 1 ? '' : 's'} not published (\`--force\` publishes them)`);
