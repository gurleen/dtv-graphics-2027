/**
 * Where the live view feed pushes, and the key it sends: what an operator saved on the Tools page, else `LIVE_PUSH_URL`
 * and `LIVE_PUSH_TOKEN` in the server's environment. It is a file of its own beside the database, never in it, because
 * `db:push` uploads the database to a public bucket and a pull replaces it. No client is ever sent the key.
 */

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { LiveTarget } from '@dtv/api';
import { z } from 'zod';

const Saved = z.object({ url: z.string().min(1), key: z.string().min(1) });
type Saved = z.infer<typeof Saved>;

/** The live page's endpoint, for an address typed without a path. */
const PUSH_PATH = '/api/push';

export type SaveResult = { readonly ok: true; readonly target: LiveTarget } | { readonly ok: false; readonly detail: string };

export interface LiveTargetStore {
  status(): LiveTarget;
  /** The variables the feed reads, or null until it has both a URL and a key. They go in its environment, which keeps the key off argv. */
  env(): { readonly LIVE_PUSH_URL: string; readonly LIVE_PUSH_TOKEN: string } | null;
  /** A blank `key` keeps the one in use, but only for the same site: it is never sent to a new one. */
  save(input: { readonly url: string; readonly key: string }): Promise<SaveResult>;
}

export function createLiveTarget(options: {
  readonly file: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Runs after a save, before it answers. */
  readonly changed?: () => Promise<void>;
}): LiveTargetStore {
  const { file, env } = options;
  const read = (): Saved | null => {
    try {
      return Saved.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      return null;
    }
  };
  let saved = read();
  const inUse = () => saved ?? { url: env.LIVE_PUSH_URL ?? '', key: env.LIVE_PUSH_TOKEN ?? '' };
  const status = (): LiveTarget => ({ url: inUse().url || null, hasKey: inUse().key !== '', saved: saved !== null });

  return {
    status,
    env: () => {
      const { url, key } = inUse();
      return url && key ? { LIVE_PUSH_URL: url, LIVE_PUSH_TOKEN: key } : null;
    },
    async save(input) {
      const url = URL.parse(input.url.trim());
      if (!url || !/^https?:$/.test(url.protocol)) return { ok: false, detail: 'The URL must start with https:// or http://' };
      if (url.pathname === '/') url.pathname = PUSH_PATH;
      const before = inUse();
      const typed = input.key.trim();
      if (!typed && !before.key) return { ok: false, detail: 'Enter the key too' };
      if (!typed && URL.parse(before.url)?.origin !== url.origin) return { ok: false, detail: 'Enter the key again: the saved one belongs to another site' };
      const key = typed || before.key;
      // Checked here because `fetch` quotes a malformed header in its error, which the feed would log.
      if (!/^[\x21-\x7e]+$/.test(key)) return { ok: false, detail: 'The key cannot hold spaces or special characters' };
      const next = { url: url.href, key };
      writeFileSync(`${file}.new`, JSON.stringify(next, null, 2), { mode: 0o600 });
      renameSync(`${file}.new`, file);
      saved = next;
      await options.changed?.();
      return { ok: true, target: status() };
    },
  };
}
