import { afterEach, beforeEach, expect, test } from 'bun:test';
import { serveReceiver } from '../scripts/receiver';
import { createReporter, type PushResult, send, Target } from './send';
import type { LiveSnapshot } from './snapshot';

const INVALID = { version: 1 } as unknown as LiveSnapshot;
const signal = new AbortController().signal;
let server: ReturnType<typeof serveReceiver>;
const target = (token = 'secret-token', path = '/api/push') => Target.parse({ LIVE_PUSH_URL: `http://localhost:${server.port}${path}`, LIVE_PUSH_TOKEN: token });

beforeEach(() => {
  server = serveReceiver({ port: 0, token: 'secret-token', accepted: () => {} });
});
afterEach(() => server.stop(true));

test('a refused snapshot carries its issues, and a wrong token names the variable to fix', async () => {
  const refused = await send(target(), INVALID, signal);
  expect(refused).toMatchObject({ ok: false, reason: expect.stringContaining('400') });
  expect(!refused.ok && refused.issues.some((issue) => issue.startsWith('sentAt: '))).toBe(true);
  expect(await send(target('wrong'), INVALID, signal)).toMatchObject({ ok: false, reason: expect.stringMatching(/401.*LIVE_PUSH_TOKEN/) });
});

test('a page that answers 200 or redirects to a sign-in is not taken for a push that landed', async () => {
  const site = Bun.serve({
    port: 0,
    routes: { '/login': new Response('<h1>Sign in</h1>'), '/api/push': Response.redirect('/login', 303) },
  });
  const at = (path: string) => Target.parse({ LIVE_PUSH_URL: `http://localhost:${site.port}${path}`, LIVE_PUSH_TOKEN: 'x' });
  try {
    expect(await send(at('/login'), INVALID, signal)).toMatchObject({ ok: false, reason: expect.stringContaining('LIVE_PUSH_URL') });
    expect(await send(at('/api/push'), INVALID, signal)).toMatchObject({ ok: false, reason: '303' });
  } finally {
    await site.stop(true);
  }
});

test('a receiver that is not there is a failed push, not a crash', async () => {
  const gone = target();
  await server.stop(true);
  expect(await send(gone, INVALID, signal)).toMatchObject({ ok: false });
});

test('a target needs an http(s) URL and a token fit for a header', () => {
  const parses = (LIVE_PUSH_URL: string, LIVE_PUSH_TOKEN: string) => Target.safeParse({ LIVE_PUSH_URL, LIVE_PUSH_TOKEN }).success;
  expect([parses('https://x.dev/api/push', 'abc'), parses('x.dev/api/push', 'abc'), parses('ftp://x.dev/', 'abc'), parses('https://x.dev/', 'a\nb')]).toEqual([true, false, false, false]);
});

test('the log says when pushing starts to work, fails, changes why, and recovers, with each issue once', () => {
  const lines: string[] = [];
  const report = createReporter('x.dev', (line) => lines.push(line));
  const bad = (...issues: string[]): PushResult => ({ ok: false, reason: '400 Snapshot failed validation', issues });
  const down: PushResult = { ok: false, reason: 'ConnectionRefused', issues: [] };
  for (const result of [{ ok: true }, { ok: true }, down, down, bad('a: no'), bad('a: no', 'b: no'), bad('b: no'), { ok: true }, { ok: true }, bad('a: no')] as PushResult[]) report(result);
  expect(lines).toEqual([
    'first push reached x.dev',
    'push to x.dev failed, retrying: ConnectionRefused',
    'push to x.dev failed, retrying: 400 Snapshot failed validation',
    '  a: no',
    '  b: no',
    'recovered, pushing to x.dev again',
    'push to x.dev failed, retrying: 400 Snapshot failed validation',
    '  a: no',
  ]);
});
