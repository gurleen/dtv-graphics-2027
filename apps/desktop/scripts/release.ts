/**
 * Releases the installed app: checks this commit, builds and packs it for Windows and macOS, and uploads it to the
 * release feed, the `dtv-app` R2 bucket, where the Tools page of every install finds it, and to a GitHub release.
 *
 *   bun run release             release this commit
 *   bun run release --notes=... the same, with this text above the commit list on GitHub
 *   bun run release --dry-run   do everything but upload; the packages stay in build/app/releases
 *
 * The version is `<year>.<month and day>.<n>`, such as 2026.1223.0, and n counts the day's releases. Both
 * systems get the same version. Needs a Mac with Apple silicon, a clean checkout with every scene signed (`bun run riv:build`), the .NET SDK, and wrangler and gh logged in. The
 * commit must be on GitHub, because the release tags it there. A transfer that fails is tried up to six times. After a
 * release that still fails, run it again: an install sees a version only once all of its files are up.
 *
 * Every version stays in the feed: a machine several versions behind takes its own package from there to go back to.
 */

import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from './build';
import { mergeFeeds, nextVersion, releaseNotes, type Feed } from './feed';
import { reasonOf, retrying, settled } from './retry';

const ROOT = resolve(import.meta.dir, '../../..');
const BUCKET = process.env.DTV_RELEASE_BUCKET ?? 'dtv-app';
const ORIGIN = process.env.DTV_RELEASE_ORIGIN ?? 'https://pub-6c4e94726c2342a4aae434f63d569eee.r2.dev';
const ID = 'DtvGraphics';
const TARGETS = [
  { os: 'win', name: 'Windows', feed: 'releases.win.json', setup: `${ID}-win-Setup.exe`, versioned: (version: string) => `${ID}-${version}-Setup.exe` },
  { os: 'mac', name: 'macOS', feed: 'releases.osx.json', setup: `${ID}-osx-Setup.pkg`, versioned: (version: string) => `${ID}-${version}-osx-Setup.pkg` },
] as const;
const OUT = join(ROOT, 'build/app/releases');
// Strict, so a mistyped --dry-run does not release.
const { 'dry-run': dryRun, notes: lead } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false }, notes: { type: 'string' } } }).values;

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
const head = run('reading the commit', ['git', 'rev-parse', 'HEAD']).trim();
const commit = head.slice(0, 7);
run('fetching from GitHub', ['git', 'fetch', '--quiet', '--tags', 'origin']);
if (!dryRun && !run('looking for the commit on GitHub', ['git', 'branch', '--remotes', '--contains', head]).trim()) stop('Push this commit first: the GitHub release tags it.');
run('checking the signed scenes', ['bun', 'scripts/riv_status.ts']);
run('running bun run check', ['bun', 'run', 'check']);

const give = (error: unknown): never => stop(reasonOf(error));
/** A feed as uploaded, past any cache; empty before the first release. */
async function readFeed(name: string): Promise<Feed> {
  const response = await fetch(`${ORIGIN}/${name}?at=${Date.now()}`, { cache: 'no-store' });
  if (response.status === 404) return { Assets: [] };
  if (!response.ok) throw new Error(`${ORIGIN}/${name} answered ${response.status}`);
  return (await response.json()) as Feed;
}
const live = await settled(TARGETS.map(async (target) => ({ target, feed: await retrying(`reading ${target.feed}`, () => readFeed(target.feed)) }))).catch(give);
const github = JSON.parse(run('reading the GitHub releases', ['gh', 'release', 'list', '--limit', '100', '--json', 'tagName,isDraft'])) as { tagName: string; isDraft: boolean }[];
const published = github.filter((release) => !release.isDraft).map((release) => release.tagName.replace(/^v/, ''));
const version = nextVersion([...live.flatMap(({ feed }) => feed.Assets.map((asset) => asset.Version)), ...published], new Date());
const tag = `v${version}`;
const before = Bun.spawnSync(['git', 'describe', '--tags', '--abbrev=0', '--match', 'v20*'], { cwd: ROOT, stderr: 'ignore' }).stdout.toString().trim();
const commits = run('listing the commits', ['git', 'log', '--no-merges', '--format=%s', before ? `${before}..HEAD` : 'HEAD', '--max-count=50']);
const notes = releaseNotes({ commits: commits.split('\n').filter(Boolean), ...(lead ? { lead } : {}) });

rmSync(OUT, { recursive: true, force: true });
console.log(`packing ${version} from ${commit}`);
const releases = await Promise.all(
  live.map(async ({ target, feed }) => {
    const dir = join(OUT, target.os);
    mkdirSync(dir, { recursive: true });
    // The newest release goes in first: the pack makes a delta from it.
    const newest = feed.Assets.find((asset) => asset.Type === 'Full');
    if (newest) {
      const body = await retrying(`downloading ${newest.FileName}`, async () => {
        const response = await fetch(`${ORIGIN}/${newest.FileName}`);
        if (!response.ok) throw new Error(`it answered ${response.status}`);
        return response.arrayBuffer();
      }).catch(give);
      await Bun.write(join(dir, newest.FileName), body);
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
  console.log(`${notes}\ndry run: ${version} is in ${OUT}, not uploaded`);
  process.exit(0);
}

/** Runs a command, and throws what it printed, without its banners and blank lines, when it fails. */
async function attempt(command: string[]) {
  const child = Bun.spawn(command, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([child.stdout.text(), child.stderr.text(), child.exited]);
  if (code === 0) return out;
  const lines = Bun.stripANSI(`${out}\n${err}`).split('\n').map((line) => line.trim()).filter(Boolean);
  throw new Error(lines.find((line) => /error/i.test(line)) ?? lines.at(-1) ?? `${command[0]} exited ${code}`);
}
async function upload(dir: string, name: string, cache: string) {
  await retrying(`uploading ${name}`, () => attempt(['bunx', 'wrangler', 'r2', 'object', 'put', `${BUCKET}/${name}`, '--file', join(dir, name), '--cache-control', cache, '--remote']));
  console.log(`uploaded ${name}`);
}
const forever = 'public, max-age=31536000, immutable';
/** A draft until the feeds are up: nobody sees it, and its tag does not exist yet. */
async function draft() {
  const files = releases.map(({ target, dir }) => join(dir, target.setup));
  await retrying('drafting the GitHub release', async () => {
    // One that a failed try or a failed release left. A published release never has this version: see `nextVersion`.
    const drafts = JSON.parse(await attempt(['gh', 'release', 'list', '--limit', '100', '--json', 'tagName,isDraft'])) as typeof github;
    if (drafts.some((release) => release.isDraft && release.tagName === tag)) await attempt(['gh', 'release', 'delete', tag, '--yes']);
    await attempt(['gh', 'release', 'create', tag, ...files, '--draft', '--target', head, '--title', version, '--notes', notes]);
  });
  console.log('drafted the GitHub release');
}
const packages = releases.flatMap(({ target, dir, added }) => [...added.map((asset) => asset.FileName), target.versioned(version)].map((name) => upload(dir, name, forever)));
await settled([draft(), ...packages]).catch(give);
await settled(releases.map(({ target, dir }) => upload(dir, target.setup, 'no-cache'))).catch(give);
// Last: an install sees the version only once all of it is up.
await settled(releases.map(({ target, dir }) => upload(dir, target.feed, 'no-cache'))).catch(give);

await settled(
  TARGETS.map((target) =>
    retrying(`checking ${target.feed}`, async () => {
      if (!(await readFeed(target.feed)).Assets.some((asset) => asset.Version === version)) throw new Error(`${ORIGIN}/${target.feed} does not list ${version} yet; check it before the show`);
    }),
  ),
).catch(give);
console.log('publishing the GitHub release');
await retrying('publishing the GitHub release', () => attempt(['gh', 'release', 'edit', tag, '--draft=false', '--latest'])).catch(give);
const { url } = JSON.parse(run('checking the GitHub release', ['gh', 'release', 'view', tag, '--json', 'url'])) as { url: string };
console.log(`released ${version} (${commit}): ${url}`);
for (const { target } of releases) console.log(`First install on ${target.name}: ${ORIGIN}/${target.setup}`);
console.log('Installed apps: Tools, App, Check for updates');
