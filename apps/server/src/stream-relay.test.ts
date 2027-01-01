import { expect, test } from 'bun:test';
import { rewritePlaylist, streamPath, streamRelay } from './stream-relay';

const LINK = 'https://cdn.example.com/live/game.m3u8?token=abc';
const PLAYLIST = `#EXTM3U
#EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x1
#EXT-X-STREAM-INF:BANDWIDTH=800000
low/index.m3u8

https://other.example.com/high.m3u8`;

/** A stream host that answers from `replies`, and the requests it got. */
const host = (replies: Readonly<Record<string, () => Response>>) => {
  const asked: { url: string; headers: Headers }[] = [];
  const relay = streamRelay({
    key: 'a-key-for-the-test',
    find: (name) => (name === '401' ? LINK : null),
    fetch: async (url, init) => {
      asked.push({ url, headers: new Headers(init.headers) });
      const reply = replies[url];
      if (!reply) throw new Error('refused');
      return reply();
    },
  });
  return { asked, ask: (path: string, headers: Record<string, string> = {}) => relay(new Request(`http://localhost${path}`, { headers })) };
};
const playlist = (text: string) => () => new Response(text, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });

test('every URL in a playlist comes back through the relay, resolved against the playlist’s own URL', () => {
  expect(rewritePlaylist(PLAYLIST, LINK, (url) => `<${url}>`)).toBe(`#EXTM3U
#EXT-X-KEY:METHOD=AES-128,URI="<https://cdn.example.com/live/key.bin>",IV=0x1
#EXT-X-STREAM-INF:BANDWIDTH=800000
<https://cdn.example.com/live/low/index.m3u8>

<https://other.example.com/high.m3u8>`);
  expect(rewritePlaylist('#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://drm"', LINK, () => 'no')).toBe('#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://drm"');
});

test('a stream plays by its name, and its segments by the URLs its playlist hands out', async () => {
  const segment = 'https://cdn.example.com/live/1.ts';
  const { ask, asked } = host({
    [LINK]: playlist('#EXTM3U\n1.ts'),
    [segment]: () => new Response('bytes', { status: 206, headers: { 'content-type': 'video/mp2t', 'content-range': 'bytes 0-4/9', 'set-cookie': 'a=b' } }),
  });
  const index = await ask(streamPath('401', LINK));
  expect(index.headers.get('content-type')).toBe('application/vnd.apple.mpegurl');
  const [, child] = (await index.text()).split('\n');
  expect(child).toStartWith('/streams/x/');
  const reply = await ask(child!, { range: 'bytes=0-4' });
  expect([reply.status, reply.headers.get('content-range'), reply.headers.get('set-cookie'), await reply.text()]).toEqual([206, 'bytes 0-4/9', null, 'bytes']);
  expect(asked[1]!.headers.get('range')).toBe('bytes=0-4');
  expect(asked[1]!.headers.get('user-agent')).toContain('Mozilla');
});

test('it relays nothing it did not hand out', async () => {
  const { ask, asked } = host({});
  const forged = Buffer.from('http://192.168.1.1/admin').toString('base64url');
  for (const path of [`/streams/x/AAAAAAAAAAAAAAAAAAAAAA/${forged}`, `/streams/x//${forged}`, '/streams/402/0123456789/index.m3u8', '/streams/401/0123456789/index.m3u8', '/streams/']) {
    expect((await ask(path)).status, path).toBe(404);
  }
  expect(asked).toEqual([]);
});

test('a host that is down is a 502, and its own refusal passes through', async () => {
  expect((await host({}).ask(streamPath('401', LINK))).status).toBe(502);
  expect((await host({ [LINK]: () => new Response('no', { status: 403 }) }).ask(streamPath('401', LINK))).status).toBe(403);
});
