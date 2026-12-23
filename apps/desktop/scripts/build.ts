/**
 * Builds the installed app and packs it with Velopack.
 *
 *   bun apps/desktop/scripts/build.ts --version=1.2.3 [--os=win|mac] [--id=DtvGraphics] [--out=build/app/releases]
 *
 * `--os` defaults to win, which a Mac can build too; mac needs a Mac with Apple silicon. `--out` keeps every package packed into it: a version packed after
 * another also gets a delta from it. Needs the signed scenes (`bun run riv:pull`) and the .NET SDK, which runs `vpk`
 * at the version `.config/dotnet-tools.json` pins; keep that the same as the `velopack` package's.
 */

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../..');
const TARGETS = {
  win: { bun: 'bun-windows-x64', exe: 'dtv.exe', runtime: 'win-x64', directive: '[win]' },
  mac: { bun: 'bun-darwin-arm64', exe: 'dtv', runtime: 'osx-arm64', directive: '[osx]' },
} as const;

export interface BuildOptions {
  readonly version: string;
  readonly os: keyof typeof TARGETS;
  readonly id: string;
  readonly title: string;
  readonly out: string;
  /** Changes the files before they are packed; the end-to-end test makes a version that cannot start with it. */
  readonly prepare?: (dir: string) => void;
}

async function run(command: string[], what: string) {
  const child = Bun.spawn(command, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([child.stdout.text(), child.stderr.text(), child.exited]);
  if (code !== 0) throw new Error(`${what} failed:\n${out}${err}`);
}

/** Once per process: builds that run side by side would restore into the same folder. */
let restored: Promise<void> | null = null;
const restoreTools = () => (restored ??= run(['dotnet', 'tool', 'restore'], 'dotnet tool restore'));

/** Limits the Mac installer to the user's own Applications folder: in the shared one root owns the app, and every update asks for a password. */
async function installForUser(setup: string) {
  const dir = `${setup}.expanded`;
  rmSync(dir, { recursive: true, force: true });
  await run(['pkgutil', '--expand', setup, dir], 'pkgutil --expand');
  const file = join(dir, 'Distribution');
  const before = readFileSync(file, 'utf8');
  const after = before.replace('enable_localSystem="true"', 'enable_localSystem="false"');
  if (after === before) throw new Error(`${setup} no longer says enable_localSystem="true"; see what vpk writes now`);
  writeFileSync(file, after);
  await run(['pkgutil', '--flatten', dir, setup], 'pkgutil --flatten');
  rmSync(dir, { recursive: true });
}

/** One pack at a time: on Windows, two that start together share a temporary folder and delete each other's files. */
let packing: Promise<unknown> = Promise.resolve();

export async function build(options: BuildOptions) {
  const target = TARGETS[options.os];
  const dir = join(ROOT, 'build/app/files', `${options.id}-${options.os}-${options.version}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  mkdirSync(options.out, { recursive: true });

  const app = { id: options.id, version: options.version };
  const built = await Bun.build({
    entrypoints: [join(ROOT, 'apps/desktop/src/main.ts')],
    target: 'bun',
    minify: true,
    define: { DTV_APP: JSON.stringify(app) },
    compile: {
      target: target.bun,
      outfile: join(dir, target.exe),
      // Settings come from the data folder's dtv.env, never from whatever folder the app is started in.
      autoloadDotenv: false,
      autoloadBunfig: false,
      ...(options.os === 'win' ? { windows: { hideConsole: true } } : {}),
    },
  });
  if (!built.success) throw new AggregateError(built.logs, 'the executable did not build');
  cpSync(join(ROOT, 'assets'), join(dir, 'assets'), { recursive: true });
  cpSync(join(ROOT, 'build/riv'), join(dir, 'riv'), { recursive: true });
  options.prepare?.(dir);

  await restoreTools();
  const pack = () =>
    run(
      ['dotnet', 'vpk', target.directive, 'pack', '--skip-updates', '--yes', '--packId', options.id, '--packVersion', options.version, '--packTitle', options.title,
        '--packDir', dir, '--mainExe', target.exe, '--runtime', target.runtime, '--outputDir', options.out],
      'vpk pack',
    );
  const packed = packing.then(pack, pack);
  packing = packed;
  await packed;
  if (options.os === 'mac') await installForUser(join(options.out, `${options.id}-osx-Setup.pkg`));
}

if (import.meta.main) {
  const flag = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const version = flag('version');
  const os = flag('os') ?? 'win';
  if (!version || !(os === 'win' || os === 'mac')) {
    console.error('usage: bun apps/desktop/scripts/build.ts --version=1.2.3 [--os=win|mac] [--id=DtvGraphics] [--out=<dir>]');
    process.exit(1);
  }
  const out = resolve(flag('out') ?? join(ROOT, 'build/app/releases'));
  await build({ version, os, id: flag('id') ?? 'DtvGraphics', title: 'DTV Graphics', out });
  console.log(`packed ${version} for ${os} into ${out}`);
}
