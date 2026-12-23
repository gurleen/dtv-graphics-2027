import { expect, test } from 'bun:test';
import { type AppControl, createAppService } from './app';

type Status = ReturnType<AppControl['status']>;

function rig(options: { onAir?: boolean; running?: boolean; status?: Partial<Status>; installed?: boolean } = {}) {
  const calls: string[] = [];
  const changed = new Set<() => void>();
  let status: Status = {
    version: '1.0.0', data: '/data', task: null, progress: null, available: null, downloaded: false, checkedAt: null, previous: null, notice: null, ...options.status,
  };
  const step = (name: string) => async () => void calls.push(name);
  const control: AppControl = {
    status: () => status,
    onChange: (listener) => (changed.add(listener), () => changed.delete(listener)),
    check: async () => {
      throw new Error('the feed did not answer');
    },
    download: step('download'), install: step('install'), goBack: step('goBack'), quit: step('quit'),
  };
  const feed = (state: 'running' | 'stopped') => ({ feed: () => ({ state }), onChange: () => () => {} });
  const service = createAppService({
    feeds: { statcrew: feed(options.running ? 'running' : 'stopped'), allsport: feed('stopped'), liveview: feed('stopped') } as never,
    store: { status: () => ({ onAir: options.onAir ?? false }), onChange: () => () => {} } as never,
    ...(options.installed === false ? {} : { control }),
  });
  const set = (patch: Partial<Status>) => {
    status = { ...status, ...patch };
    for (const listener of changed) listener();
  };
  return { service, calls, set };
}

test('an install or a way back waits for program and the feeds; a download and Quit do not', async () => {
  const { service, calls } = rig({ onAir: true, running: true });
  expect(await service.install()).toEqual({ ok: false, detail: 'A graphic is on program. StatCrew is running. Stop that first.' });
  expect((await service.goBack()).ok).toBe(false);
  expect((await service.download()).ok).toBe(true);
  expect((await service.quit()).ok).toBe(true);
  expect(calls).toEqual(['download', 'quit']);
});

test('one step runs at a time, though a download does not hold up Quit', async () => {
  const downloading = rig({ status: { task: 'downloading' } });
  expect(await downloading.service.install()).toEqual({ ok: false, detail: 'The app is already downloading' });
  expect((await downloading.service.quit()).ok).toBe(true);
  expect((await rig({ status: { task: 'installing' } }).service.quit()).ok).toBe(false);
});

test('a step that fails says why, and a checkout refuses every step', async () => {
  expect(await rig().service.check()).toEqual({ ok: false, detail: 'the feed did not answer' });
  const checkout = rig({ installed: false });
  expect((await checkout.service.quit()).ok).toBe(false);
  expect(checkout.calls).toEqual([]);
});

test('the stream sends each change once and ends with its signal', async () => {
  const { service, set } = rig();
  const end = new AbortController();
  const stream = service.watch(end.signal);
  expect((await stream.next()).value).toMatchObject({ version: '1.0.0', task: null, busy: [] });
  const next = stream.next();
  set({});
  set({ task: 'downloading', progress: 5 });
  expect((await next).value).toMatchObject({ task: 'downloading', progress: 5 });
  end.abort();
  expect((await stream.next()).done).toBe(true);
});
