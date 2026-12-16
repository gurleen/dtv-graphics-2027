import { beforeEach, expect, test } from 'bun:test';
import { createPusher, type Pusher } from './pusher';

let now: number;
let pending: { at: number; run: () => void }[];
/** When each push began and the state it sent. */
let sent: [number, string][];
let state: string;
let answer: () => Promise<boolean>;
let signal: AbortSignal | undefined;
let pusher: Pusher;

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Moves the clock to `to`, running each timer at its own time. */
async function advance(to: number) {
  await settle();
  for (;;) {
    const due = pending.filter((timer) => timer.at <= to).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    pending.splice(pending.indexOf(due), 1);
    now = due.at;
    due.run();
    await settle();
  }
  now = to;
}

const change = (next: string) => {
  state = next;
  pusher.changed();
};

beforeEach(() => {
  now = 0;
  pending = [];
  sent = [];
  answer = async () => true;
  pusher = createPusher(
    (given) => {
      signal = given;
      sent.push([now, state]);
      return answer();
    },
    {
      now: () => now,
      set: (run, delayMs) => {
        const timer = { at: now + delayMs, run };
        pending.push(timer);
        return timer;
      },
      clear: (timer) => void (pending = pending.filter((each) => each !== timer)),
    },
  );
});

test('a burst of changes gives one push now and one with the latest state 500 ms later', async () => {
  change('a');
  await advance(0);
  for (const at of [50, 100, 300]) {
    await advance(at);
    change(`at ${at}`);
  }
  await advance(5_000);
  expect(sent).toEqual([[0, 'a'], [500, 'at 300']]);
});

test('a slow push never overlaps the next, which goes when it is answered', async () => {
  const slow = Promise.withResolvers<boolean>();
  answer = () => slow.promise;
  change('a');
  await advance(0);
  change('b');
  await advance(3_000);
  change('c');
  expect(sent).toEqual([[0, 'a']]);
  answer = async () => true;
  slow.resolve(true);
  await advance(3_000);
  expect(sent).toEqual([[0, 'a'], [3_000, 'c']]);
});

test('with no changes a heartbeat goes every 10 to 15 s, counted from the last push', async () => {
  change('a');
  await advance(5_000);
  change('b');
  await advance(45_000);
  const gaps = sent.slice(1).map(([at], index) => at - sent[index]![0]).slice(1);
  expect(gaps.length).toBeGreaterThanOrEqual(2);
  for (const gap of gaps) {
    expect(gap).toBeGreaterThanOrEqual(10_000);
    expect(gap).toBeLessThanOrEqual(15_000);
  }
  expect(sent.at(-1)![1]).toBe('b');
});

test('a push that did not land is tried again with the latest state until one does, without speeding up on changes', async () => {
  answer = async () => false;
  change('a');
  await advance(1_000);
  change('b');
  await advance(1_999);
  expect(sent).toEqual([[0, 'a']]);
  await advance(2_000);
  answer = async () => true;
  await advance(10_000);
  expect(sent).toEqual([[0, 'a'], [2_000, 'b'], [4_000, 'b']]);
});

test('nothing goes before the first change or after a stop, which cuts off the push in flight', async () => {
  await advance(60_000);
  expect(sent).toEqual([]);
  const hung = Promise.withResolvers<boolean>();
  answer = () => hung.promise;
  change('a');
  await advance(60_000);
  expect(signal!.aborted).toBe(false);
  pusher.stop();
  expect(signal!.aborted).toBe(true);
  hung.resolve(false);
  change('b');
  await advance(120_000);
  expect(sent).toEqual([[60_000, 'a']]);
});
