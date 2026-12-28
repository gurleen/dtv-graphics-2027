import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLiveTarget } from './live-target';

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dtv-target-'));
  file = join(dir, 'live-view.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const ENV = { LIVE_PUSH_URL: 'https://env.dev/api/push', LIVE_PUSH_TOKEN: 'env-key' };

test('the environment serves until something is saved, and a save outlives a restart', async () => {
  const target = createLiveTarget({ file, env: ENV });
  expect(target.status()).toEqual({ url: ENV.LIVE_PUSH_URL, hasKey: true, saved: false });
  expect(target.env()).toEqual(ENV);
  expect((await target.save({ url: ' https://live.dev ', key: ' secret ' })).ok).toBe(true);
  const restarted = createLiveTarget({ file, env: ENV });
  expect(restarted.env()).toEqual({ LIVE_PUSH_URL: 'https://live.dev/api/push', LIVE_PUSH_TOKEN: 'secret' });
  expect(JSON.stringify(restarted.status())).not.toContain('secret');
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
});

test('the feed needs both a URL and a key, and a damaged file counts as none', () => {
  expect(createLiveTarget({ file, env: {} }).env()).toBeNull();
  expect(createLiveTarget({ file, env: { ...ENV, LIVE_PUSH_TOKEN: '' } }).env()).toBeNull();
  writeFileSync(file, '{"url":');
  expect(createLiveTarget({ file, env: {} }).status()).toEqual({ url: null, hasKey: false, saved: false });
});

test('a blank key keeps the saved one for the same site and is refused for another', async () => {
  let changes = 0;
  const target = createLiveTarget({ file, env: {}, changed: async () => void changes++ });
  expect(await target.save({ url: 'https://live.dev/api/push', key: '' })).toEqual({ ok: false, detail: 'Enter the key too' });
  await target.save({ url: 'https://live.dev/api/push', key: 'secret' });
  expect((await target.save({ url: 'https://live.dev/v2/push', key: '' })).ok).toBe(true);
  expect(target.env()?.LIVE_PUSH_TOKEN).toBe('secret');
  expect((await target.save({ url: 'https://evil.dev/api/push', key: '' })).ok).toBe(false);
  for (const [url, key] of [['live.dev', 'x'], ['ftp://live.dev', 'x'], ['https://live.dev', 'a b']] as const) expect((await target.save({ url, key })).ok).toBe(false);
  expect(target.env()?.LIVE_PUSH_URL).toBe('https://live.dev/v2/push');
  expect(changes).toBe(2);
});
