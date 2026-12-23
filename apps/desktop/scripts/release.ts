/**
 * Releases the installed app: checks this commit, builds and packs it for Windows and macOS, and uploads it to the
 * release feed, the `dtv-app` R2 bucket, where the Tools page of every install finds it.
 *
 *   bun run release             release this commit
 *   bun run release --dry-run   do everything but upload; the packages stay in build/app/releases
 *
 * The version is `<year>.<month and day>.<n>`, such as 2026.1223.0, and n counts the day's releases. Both
 * systems get the same version. Needs a Mac with Apple silicon, a clean checkout with every scene signed (`bun run riv:build`), the .NET SDK, and wrangler logged in to the DTV account.
 *
 * Every version stays in the feed: a machine several versions behind takes its own package from there to go back to.
 */

import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from './build';
import { mergeFeeds, nextVersion, type Feed } from './feed';

const ROOT = resolve(import.meta.dir, '../../..');
const BUCKET = process.env.DTV_RELEASE_BUCKET ?? 'dtv-app';
const ORIGIN = process.env.DTV_RELEASE_ORIGIN ?? 'https://pub-6c4e94726c2342a4aae434f63d569eee.r2.dev';
const ID = 'DtvGraphics';
const TARGETS = [
  { os: 'win', name: 'Windows', feed: 'releases.win.json', setup: `${ID}-win-Setup.exe`, versioned: (version: string) => `${ID}-${version}-Setup.exe` },
  { os: 'mac', name: 'macOS', feed: 'releases.osx.json', setup: `${ID}-osx-Setup.pkg`, versioned: (version: string) => `${ID}-${version}-osx-Setup.pkg` },
] as const;
const OUT = join(ROOT, 'build/app/releases');
const dryRun = process.argv.includes('--dry-run');

const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const run = (what: string, command: string[]) => {
  console.log(what);
  const result = Bun.spawnSync(command, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  if (!result.success) stop(`${what}: failed\n${result.stdout.toString().slice(-4_000)}${result.stderr.toString().slice(-4_000)}`);
  return result.stdout.toString();
};

if (process.platform !== 'darwin') stop('Release from a Mac: only a Mac can pack the macOS app.');
const dirty = run('checking for uncommitted changes', ['git', 'status', '--porcelain']).trim();
if (dirty) stop(`Commit these first, so the release is a commit:\n${dirty}`);
const commit = run('reading the commit', ['git', 'rev-parse', '--short', 'HEAD']).trim();
run('checking the signed scenes', ['bun', 'scripts/riv_status.ts']);
run('running bun run check', ['bun', 'run', 'check']);

/** A feed as uploaded, past any cache; empty before the first release. */
async function readFeed(name: string): Promise<Feed> {
  const response = await fetch(`${ORIGIN}/${name}?at=${Date.now()}`, { cache: 'no-store' });
  if (response.status === 404) return { Assets: [] };
  if (!response.ok) return stop(`${ORIGIN}/${name} answered ${response.status}`);
  return (await response.json()) as Feed;
}
const live = await Promise.all(TARGETS.map(async (target) => ({ target, feed: await readFeed(target.feed) })));
const version = nextVersion({ Assets: live.flatMap(({ feed }) => feed.Assets) }, new Date());

rmSync(OUT, { recursive: true, force: true });
console.log(`packing ${version} from ${commit}`);
const releases = await Promise.all(
  live.map(async ({ target, feed }) => {
    const dir = join(OUT, target.os);
    mkdirSync(dir, { recursive: true });
    // The newest release goes in first: the pack makes a delta from it.
    const newest = feed.Assets.find((asset) => asset.Type === 'Full');
    if (newest) {
      const response = await fetch(`${ORIGIN}/${newest.FileName}`);
      if (!response.ok) stop(`${newest.FileName} answered ${response.status}`);
      await Bun.write(join(dir, newest.FileName), response);
      await Bun.write(join(dir, target.feed), JSON.stringify({ Assets: [newest] }));
    }
    await build({ version, os: target.os, id: ID, title: 'DTV Graphics', out: dir });
    const packed = (await Bun.file(join(dir, target.feed)).json()) as Feed;
    const added = packed.Assets.filter((asset) => asset.Version === version);
    if (!added.some((asset) => asset.Type === 'Full')) stop(`vpk packed no full package of ${version} for ${target.name}`);
    await Bun.write(join(dir, target.feed), JSON.stringify(mergeFeeds(feed, added)));
    // Setup under its version too, so an older one can still be installed by hand.
    cpSync(join(dir, target.setup), join(dir, target.versioned(version)));
    return { target, dir, added };
  }),
);

if (dryRun) {
  console.log(`dry run: ${version} is in ${OUT}, not uploaded`);
  process.exit(0);
}

async function upload(dir: string, name: string, cache: string) {
  const put = Bun.spawn(['bunx', 'wrangler', 'r2', 'object', 'put', `${BUCKET}/${name}`, '--file', join(dir, name), '--cache-control', cache, '--remote'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([put.stdout.text(), put.stderr.text(), put.exited]);
  if (code !== 0) stop(`uploading ${name} failed\n${out}${err}`);
  console.log(`uploaded ${name}`);
}
const forever = 'public, max-age=31536000, immutable';
await Promise.all(releases.flatMap(({ target, dir, added }) => [...added.map((asset) => asset.FileName), target.versioned(version)].map((name) => upload(dir, name, forever))));
await Promise.all(releases.map(({ target, dir }) => upload(dir, target.setup, 'no-cache')));
// Last: an install sees the version only once all of it is up.
await Promise.all(releases.map(({ target, dir }) => upload(dir, target.feed, 'no-cache')));

for (const { target } of releases) {
  if (!(await readFeed(target.feed)).Assets.some((asset) => asset.Version === version)) stop(`${ORIGIN}/${target.feed} does not list ${version} yet; check it before the show`);
}
console.log(`released ${version} (${commit})`);
for (const { target } of releases) console.log(`First install on ${target.name}: ${ORIGIN}/${target.setup}`);
console.log('Installed apps: Tools, App, Check for updates');
