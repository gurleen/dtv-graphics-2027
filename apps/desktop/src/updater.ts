/**
 * Updates over Velopack: finds and downloads a version from the release feed, installs it, and goes back to the one
 * before. The package of the running version is kept in `<data>/previous` when a newer one is downloaded, so going back
 * needs no network.
 */

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FileSource, HttpSource, type UpdateInfo, UpdateManager } from 'velopack';

/** One package in a feed file, `releases.<channel>.json`, as Velopack writes it. */
interface Asset {
  readonly PackageId: string;
  readonly Version: string;
  readonly Type: 'Full' | 'Delta';
  readonly FileName: string;
  readonly SHA1: string;
  readonly SHA256: string;
  readonly Size: number;
}

const WINDOWS = process.platform === 'win32';
const CHANNEL = WINDOWS ? 'win' : 'osx';
const FEED_FILE = `releases.${CHANNEL}.json`;

const hash = (kind: 'sha1' | 'sha256', bytes: Uint8Array) => createHash(kind).update(bytes).digest('hex').toUpperCase();

export interface Updater {
  /** The newer version the feed has, or null. */
  check(): Promise<string | null>;
  /** Downloads what `check` found and keeps the running version's package. */
  download(progress: (percent: number) => void): Promise<void>;
  /** The version kept in `<data>/previous`, or null. */
  kept(): string | null;
  /** Starts Velopack's updater, which waits up to 60 s for this process to end, then swaps the files and starts the app. */
  installDownloaded(): void;
  installKept(): Promise<void>;
}

export function createUpdater(options: {
  readonly app: { readonly id: string; readonly version: string };
  readonly feed: string;
  /** Where Velopack keeps the packages it installed. */
  readonly packages: string;
  readonly previous: string;
}): Updater {
  const { app, previous, packages } = options;
  const feed = options.feed.replace(/\/$/, '');
  const manager = (source: HttpSource | FileSource, downgrade = false) =>
    new UpdateManager(source, { AllowVersionDowngrade: downgrade, MaximumDeltasBeforeFallback: 10 });
  let found: UpdateInfo | null = null;

  const packageName = `${app.id}-${app.version}${WINDOWS ? '' : `-${CHANNEL}`}-full.nupkg`;

  /** The running version's package: Velopack's own copy when it still has one, else the feed's. */
  async function runningPackage(): Promise<Uint8Array> {
    const local = join(packages, packageName);
    if (existsSync(local)) return Bun.file(local).bytes();
    const listed = await fetch(`${feed}/${FEED_FILE}`, { cache: 'no-store' });
    const { Assets } = (listed.ok ? await listed.json() : { Assets: [] }) as { Assets: Asset[] };
    const asset = Assets.find((each) => each.Type === 'Full' && each.Version === app.version);
    if (!asset) throw new Error(`Version ${app.version} is no longer in the release feed, so it could not be kept to go back to`);
    const response = await fetch(`${feed}/${asset.FileName}`);
    if (!response.ok) throw new Error(`Version ${app.version} could not be kept to go back to: ${asset.FileName} answered ${response.status}`);
    const bytes = await response.bytes();
    if (hash('sha256', bytes) !== asset.SHA256) throw new Error(`Version ${app.version} could not be kept to go back to: its download is damaged`);
    return bytes;
  }

  const keptFeed = (): Asset[] => {
    try {
      return (JSON.parse(readFileSync(join(previous, FEED_FILE), 'utf8')) as { Assets: Asset[] }).Assets;
    } catch {
      return [];
    }
  };
  const kept = () => {
    const [asset] = keptFeed();
    return asset && existsSync(join(previous, asset.FileName)) ? asset.Version : null;
  };

  async function keepRunning() {
    if (kept() === app.version) return;
    const bytes = await runningPackage();
    mkdirSync(previous, { recursive: true });
    for (const name of readdirSync(previous)) rmSync(join(previous, name));
    const asset: Asset = {
      PackageId: app.id, Version: app.version, Type: 'Full', FileName: packageName, SHA1: hash('sha1', bytes), SHA256: hash('sha256', bytes), Size: bytes.length,
    };
    await Bun.write(join(previous, packageName), bytes);
    // Last, so a folder with a feed file always holds the whole package.
    writeFileSync(join(previous, FEED_FILE), JSON.stringify({ Assets: [asset] }));
  }

  return {
    async check() {
      found = await manager(new HttpSource(feed)).checkForUpdatesAsync();
      return found?.TargetFullRelease.Version ?? null;
    },
    async download(progress) {
      if (!found) throw new Error('Check for updates first');
      await keepRunning();
      await manager(new HttpSource(feed)).downloadUpdateAsync(found, progress);
    },
    kept,
    installDownloaded() {
      if (!found) throw new Error('Check for updates first');
      manager(new HttpSource(feed)).waitExitThenApplyUpdate(found, true, true);
    },
    async installKept() {
      const updates = manager(new FileSource(previous), true);
      const info = await updates.checkForUpdatesAsync();
      if (!info) throw new Error('No earlier version is kept on this machine');
      await updates.downloadUpdateAsync(info);
      updates.waitExitThenApplyUpdate(info, true, true);
    },
  };
}
