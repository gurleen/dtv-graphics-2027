import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { retrying, settled } from './retry';

let said: string[];
let warn: { mockRestore(): void };
beforeEach(() => {
  said = [];
  warn = spyOn(console, 'warn').mockImplementation((line: string) => void said.push(line));
});
afterEach(() => warn.mockRestore());

const failing = (times: number) => async (tries: number) => {
  if (tries <= times) throw new Error(`500 on try ${tries}`);
  return `done on try ${tries}`;
};

test('what fails is tried again after a longer wait each time, and says why', async () => {
  const waits: number[] = [];
  expect(await retrying('uploading a', failing(2), async (ms) => void waits.push(ms))).toBe('done on try 3');
  expect(waits).toEqual([5000, 10_000]);
  expect(said).toEqual(['uploading a failed, trying again in 5 s: 500 on try 1', 'uploading a failed, trying again in 10 s: 500 on try 2']);
});

test('it gives up after six tries', async () => {
  const waits: number[] = [];
  expect(retrying('uploading a', failing(99), async (ms) => void waits.push(ms))).rejects.toThrow('uploading a failed 6 times. The last time: 500 on try 6');
  await Bun.sleep(1);
  expect(waits).toHaveLength(5);
});

test('a failure waits for the others to end', async () => {
  let ended = false;
  const slow = Bun.sleep(5).then(() => void (ended = true));
  await expect(settled([Promise.reject(new Error('no')), slow])).rejects.toThrow('no');
  expect(ended).toBe(true);
  expect(await settled([Promise.resolve(1), Promise.resolve(2)])).toEqual([1, 2]);
});
