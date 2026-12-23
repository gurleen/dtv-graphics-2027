/**
 * Where the installed app keeps things. The install folder belongs to Velopack, which replaces it on an update and
 * deletes it on an uninstall, so the show's data is in a folder beside it that neither touches:
 * `%LOCALAPPDATA%\<app id>-data` on Windows, `~/Library/Application Support/<app id>-data` on macOS.
 */

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseEnv } from 'node:util';

/** Written into the executable by `scripts/build.ts`. */
declare const DTV_APP: { readonly id: string; readonly version: string };
export const APP = DTV_APP;

/** The files an update replaces: the executable's folder. */
export const FILES = dirname(process.execPath);

const local = process.platform === 'win32' ? (process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local')) : join(homedir(), 'Library/Application Support');
export const DATA = join(local, `${APP.id}-data`);

/** Sets the variables in `<data>/dtv.env`, such as PORT and LIVE_PUSH_TOKEN. One already in the environment wins. */
export function loadSettings(file = join(DATA, 'dtv.env')) {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  for (const [name, value] of Object.entries(parseEnv(text))) process.env[name] ??= value;
}

/** Where Velopack keeps the packages it installed. */
export const PACKAGES = process.platform === 'win32' ? join(FILES, '../packages') : join(homedir(), 'Library/Caches/velopack', APP.id, 'packages');

/** The public R2 bucket `bun run release` uploads to; DTV_UPDATE_URL overrides it. */
export const RELEASES = 'https://pub-6c4e94726c2342a4aae434f63d569eee.r2.dev';
