/**
 * The scenes `riv:build` signs, what goes into each one's build, and where the builds are shared.
 *
 * A scene's digest is the SHA-256 of its inputs: the files staged for it (less the assets it does not
 * name) and the rive.yaml it is staged with. Two checkouts with the same digest for a scene get the
 * same .riv, so a build is stored once in R2 under `riv/<stem>/<digest>.riv` and any machine can take
 * it from there instead of publishing again. `build/riv-stamps/<stem>.sha256` holds the digest of the
 * local `build/riv/<stem>.riv`.
 *
 * The digest reads paths with `/` and text with LF, so a Windows checkout, where git may write CRLF,
 * agrees with the Mac that built the scene.
 *
 * The Rive CLI's version is not part of the digest: a `rive update` would otherwise publish every scene
 * again. After an update that changes signing, `riv:build --force` the scenes it affects.
 */

import { readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dir, '..');
/** The packages whose scenes the renderer plays. A stem is unique across them, as `build/riv/<stem>.riv` holds them all. */
const PACKAGES = ['graphics/basketball-v2', 'graphics/wrestling-v2'];
export const OUT = join(ROOT, 'build/riv');
export const STAMPS = join(ROOT, 'build/riv-stamps');

/** The R2 bucket builds are uploaded to with wrangler, and its public URL they are downloaded from. The database shares both. */
export const BUCKET = process.env.DTV_DB_BUCKET ?? 'dtv-db';
export const ORIGIN = (process.env.DTV_DB_ORIGIN || 'https://pub-80c21300152e43be9c3d1b41cf8aba59.r2.dev').replace(/\/$/, '');

export interface Scene {
  stem: string;
  dir: string;
  file: string;
  artboard: string;
  /** Every repository file staged with the scene: the .rml first, then scripts. */
  files: string[];
  /** The staged project's rive.yaml. */
  config: string;
  digest: string;
  /** The newest modification time among the inputs, in ms. */
  newestInput: number;
}

const posix = (path: string) => path.replaceAll('\\', '/');
const lf = (text: string) => text.replaceAll('\r\n', '\n');

/** A file's bytes as git stores them: LF in text, which is what has no NUL in its first 8000 bytes, as git judges it. */
async function stored(path: string): Promise<Uint8Array> {
  const bytes = await Bun.file(path).bytes();
  if (bytes.subarray(0, 8000).includes(0) || !bytes.includes(13)) return bytes;
  return Buffer.from(Buffer.from(bytes).toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
}

// A publish is watermarked until the project is bound to a Rive file, so each staged project
// carries the repository's `push:` binding.
async function pushBinding(): Promise<string> {
  const rootConfig = lf(await Bun.file(join(ROOT, 'rive.yaml')).text());
  return rootConfig.match(/^push:\n(?:[ \t]+.*\n?)*/m)?.[0] ?? '';
}

async function describe(dir: string, file: string, binding: string): Promise<Scene> {
  const stem = file.replace(/\.rml$/, '');
  const source = await Bun.file(join(ROOT, dir, file)).text();
  const artboard = /<Artboard name="([^"]+)"/.exec(source)?.[1];
  if (!artboard) throw new Error(`${dir}/${file} has no <Artboard name="...">`);
  // A scene names its scripts by their path in the repository, so each is staged at that path. Every script of
  // the scene's package goes along, as an unused one only has to build, and so does one it names from another
  // package (a wrestling scene uses basketball's record separator).
  const own = (await readdir(join(ROOT, dir))).filter((entry) => entry.endsWith('.luau') && !entry.endsWith('.test.luau')).map((entry) => posix(join(dir, entry)));
  const named = [...source.matchAll(/<ScriptAsset [^>]*file="([^"]+)"/g)].map((match) => match[1]!);
  const files = [...new Set([posix(join(dir, file)), ...own, ...named])];
  const config = `name: ${stem}\nmain: ${artboard}\n${binding}`;

  // The whole assets folder is staged, but only the assets a scene or its scripts name go into its digest,
  // so a new logo for one scene does not rebuild all of them.
  const texts = await Promise.all(files.map((path) => Bun.file(join(ROOT, path)).text()));
  const assets = [...new Set(texts.flatMap((text) => [...text.matchAll(/["'](assets\/[^"']+)["']/g)].map((match) => match[1]!)))].sort();
  const hash = createHash('sha256').update(config);
  let newestInput = 0;
  for (const path of [...[...files].sort(), ...assets]) {
    const input = Bun.file(join(ROOT, path));
    const exists = await input.exists();
    if (exists) newestInput = Math.max(newestInput, input.lastModified);
    hash.update(`\0${path}\0`).update(exists ? await stored(join(ROOT, path)) : new Uint8Array());
  }
  return { stem, dir, file, artboard, files, config, digest: hash.digest('hex'), newestInput };
}

/** Every scene, or those `wanted` names; exits listing the scenes when one is unknown. */
export async function scenes(wanted: readonly string[] = []): Promise<Scene[]> {
  const binding = await pushBinding();
  if (!binding) console.warn('rive.yaml has no `push:` binding; every .riv will be watermarked.');
  const all = (
    await Promise.all(
      PACKAGES.map(async (dir) =>
        Promise.all(
          (await readdir(join(ROOT, dir)))
            .filter((entry) => entry.endsWith('.rml'))
            .sort()
            .map((file) => describe(dir, file, binding)),
        ),
      ),
    )
  ).flat();
  const unknown = wanted.filter((stem) => !all.some((scene) => scene.stem === stem));
  if (unknown.length) {
    console.error(`No scene named ${unknown.join(', ')}. Scenes: ${all.map((scene) => scene.stem).join(', ')}`);
    process.exit(1);
  }
  return wanted.length ? all.filter((scene) => wanted.includes(scene.stem)) : all;
}

export const output = (scene: Scene) => Bun.file(join(OUT, `${scene.stem}.riv`));
export const stampFile = (scene: Scene) => Bun.file(join(STAMPS, `${scene.stem}.sha256`));
export const remoteKey = (scene: Scene) => `riv/${scene.stem}/${scene.digest}.riv`;

/** Whether `build/riv/<stem>.riv` is the build of the scene's current inputs. */
export async function isCurrent(scene: Scene): Promise<boolean> {
  const stamp = stampFile(scene);
  return (await output(scene).exists()) && (await stamp.exists()) && (await stamp.text()).trim() === scene.digest;
}

export async function stamp(scene: Scene): Promise<void> {
  await Bun.write(stampFile(scene), `${scene.digest}\n`);
}

/** Downloads the shared build of the scene's current inputs into build/riv. False when R2 has none. */
export async function download(scene: Scene): Promise<boolean> {
  const url = `${ORIGIN}/${remoteKey(scene)}`;
  const response = await fetch(url);
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  await Bun.write(output(scene), await response.arrayBuffer());
  await stamp(scene);
  return true;
}

/** Whether R2 already holds the build of the scene's current inputs. */
export async function isShared(scene: Scene): Promise<boolean> {
  const url = `${ORIGIN}/${remoteKey(scene)}`;
  const response = await fetch(url, { method: 'HEAD' });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return true;
}

/** Uploads build/riv/<stem>.riv, which must be current, to R2 through wrangler. */
export function upload(scene: Scene): void {
  const put = Bun.spawnSync(
    ['bunx', 'wrangler', 'r2', 'object', 'put', `${BUCKET}/${remoteKey(scene)}`, '--file', join(OUT, `${scene.stem}.riv`), '--content-type', 'application/octet-stream', '--cache-control', 'public, max-age=31536000, immutable', '--remote'],
    { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' },
  );
  if (put.exitCode !== 0) throw new Error(`upload of ${scene.stem} to ${BUCKET}/${remoteKey(scene)} failed; is wrangler logged in to the DTV account?\n${put.stderr}`);
}
