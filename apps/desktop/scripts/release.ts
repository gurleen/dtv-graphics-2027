/**
 * Releases the installed app: checks this commit, builds and packs it for Windows, and uploads it to the release feed,
 * the `dtv-app` R2 bucket, where the Tools page of every install finds it.
 *
 *   bun run release             release this commit
 *   bun run release --dry-run   do everything but upload; the packages stay in build/app/releases
 *
 * The version is `<year>.<month and day>.<n>`, such as 2026.1223.0, and n counts the day's releases. Needs a clean
 * checkout with every scene signed (`bun run riv:build`), the .NET SDK, and wrangler logged in to the DTV account.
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
const FEED = 'releases.win.json';
const SETUP = `${ID}-win-Setup.exe`;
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

const dirty = run('checking for uncommitted changes', ['git', 'status', '--porcelain']).trim();
if (dirty) stop(`Commit these first, so the release is a commit:\n${dirty}`);
const commit = run('reading the commit', ['git', 'rev-parse', '--short', 'HEAD']).trim();
run('checking the signed scenes', ['bun', 'scripts/riv_status.ts']);
run('running bun run check', ['bun', 'run', 'check']);

/** The feed as uploaded, past any cache; none before the first release. */
async function readFeed(): Promise<Feed> {
  const response = await fetch(`${ORIGIN}/${FEED}?at=${Date.now()}`, { cache: 'no-store' });
  if (response.status === 404) return { Assets: [] };
  if (!response.ok) return stop(`${ORIGIN}/${FEED} answered ${response.status}`);
  return (await response.json()) as Feed;
}
const live = await readFeed();
const version = nextVersion(live, new Date());

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
// The newest release goes in first: the pack makes a delta from it.
const newest = live.Assets.find((asset) => asset.Type === 'Full');
if (newest) {
  console.log(`downloading ${newest.Version}, to make a delta from it`);
  const response = await fetch(`${ORIGIN}/${newest.FileName}`);
  if (!response.ok) stop(`${newest.FileName} answered ${response.status}`);
  await Bun.write(join(OUT, newest.FileName), response);
  await Bun.write(join(OUT, FEED), JSON.stringify({ Assets: [newest] }));
}

console.log(`packing ${version} from ${commit}`);
await build({ version, os: 'win', id: ID, title: 'DTV Graphics', out: OUT });
const packed = (await Bun.file(join(OUT, FEED)).json()) as Feed;
const added = packed.Assets.filter((asset) => asset.Version === version);
if (!added.some((asset) => asset.Type === 'Full')) stop(`vpk packed no full package of ${version}`);
await Bun.write(join(OUT, FEED), JSON.stringify(mergeFeeds(live, added)));
// Setup under its version too, so an older one can still be installed by hand.
const versionedSetup = `${ID}-${version}-Setup.exe`;
cpSync(join(OUT, SETUP), join(OUT, versionedSetup));

if (dryRun) {
  console.log(`dry run: ${version} is in ${OUT}, not uploaded`);
  process.exit(0);
}

const upload = (name: string, cache: string) =>
  run(`uploading ${name}`, ['bunx', 'wrangler', 'r2', 'object', 'put', `${BUCKET}/${name}`, '--file', join(OUT, name), '--cache-control', cache, '--remote']);
const forever = 'public, max-age=31536000, immutable';
for (const asset of added) upload(asset.FileName, forever);
upload(versionedSetup, forever);
upload(SETUP, 'no-cache');
// Last: an install sees the version only once all of it is up.
upload(FEED, 'no-cache');

const published = await readFeed();
if (!published.Assets.some((asset) => asset.Version === version)) stop(`${ORIGIN}/${FEED} does not list ${version} yet; check it before the show`);
console.log(`released ${version} (${commit})\nFirst install: ${ORIGIN}/${SETUP}\nInstalled apps: Tools, App, Check for updates`);
