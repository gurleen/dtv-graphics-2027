import { expect, test } from 'bun:test';
import { holdStreams, lightest } from './stream-hold';
import type { Answer, Opened } from './stream-relay';

const MASTER = 'https://cdn.example.com/live/master.m3u8';
const master = (session: number) => `#EXTM3U
#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=10,BANDWIDTH=2500000,CODECS="avc1,mp4a"
high.m3u8?s=${session}
#EXT-X-STREAM-INF:BANDWIDTH=300000
#EXT-X-SOMETHING
low.m3u8?s=${session}`;
const low = (session: number) => `https://cdn.example.com/live/low.m3u8?s=${session}`;
const LIVE = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n1.ts';
const refused = (): Answer => ({ playlist: null, response: new Response('no', { status: 403 }) });

/** A relay that answers from `answers`, and a clock that moves when `tick` is called. */
const stand = (answers: { open: () => Answer; ask: (url: string) => Answer }) => {
  const log: string[] = [];
  let go: (() => void)[] = [];
  let opened: Opened | null = { url: MASTER, text: master(1) };
  const hold = holdStreams(
    { open: async (name) => (log.push(`open ${name}`), answers.open()), ask: async (url) => (log.push(url), answers.ask(url)) },
    () => opened,
    (ms, signal) => {
      log.push(`wait ${ms}`);
      return new Promise((resolve) => {
        go.push(resolve);
        signal.addEventListener('abort', () => resolve());
      });
    },
  );
  const tick = async () => {
    const due = go;
    go = [];
    due.forEach((each) => each());
    await Bun.sleep(1);
  };
  return { hold, log, tick, reopened: (next: Opened) => void (opened = next) };
};

test('the lightest quality is the one with the least bandwidth, and a lone playlist is its own', () => {
  expect(lightest({ url: MASTER, text: master(1) })).toBe(low(1));
  expect(lightest({ url: MASTER, text: LIVE })).toBe(MASTER);
  expect(lightest({ url: MASTER, text: null })).toBe(MASTER);
});

test('a link is opened at once and its lightest playlist asked for at a player’s pace, whichever session was opened last', async () => {
  const { hold, log, tick, reopened } = stand({ open: () => ({ playlist: { url: MASTER, text: master(1) } }), ask: () => ({ playlist: { url: MASTER, text: LIVE } }) });
  hold.follow(new Map([['401', 'a']]));
  await tick();
  expect(log).toEqual(['open 401', low(1), 'wait 4000']);
  reopened({ url: MASTER, text: master(2) });
  // The same links again start nothing anew.
  hold.follow(new Map([['401', 'a']]));
  await tick();
  expect(log.slice(3)).toEqual([low(2), 'wait 4000']);
  hold.close();
  await tick();
  expect(log).toHaveLength(5);
});

test('a stream that stops answering is opened again, less and less often, and a new link starts at once', async () => {
  const { hold, log, tick } = stand({ open: () => ({ playlist: { url: MASTER, text: master(1) } }), ask: refused });
  hold.follow(new Map([['401', 'a']]));
  for (let index = 0; index < 7; index++) await tick();
  expect(log.filter((line) => line.startsWith('wait'))).toEqual(['wait 5000', 'wait 10000', 'wait 20000', 'wait 40000', 'wait 80000', 'wait 120000', 'wait 120000']);
  const before = log.length;
  hold.follow(new Map([['401', 'b']]));
  await Bun.sleep(1);
  expect(log.slice(before)).toEqual(['open 401', low(1), 'wait 5000']);
  hold.follow(new Map());
  await tick();
  expect(log).toHaveLength(before + 3);
});
