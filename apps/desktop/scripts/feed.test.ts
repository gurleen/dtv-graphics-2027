import { expect, test } from 'bun:test';
import { type FeedAsset, mergeFeeds, nextVersion } from './feed';

const asset = (Version: string, Type: 'Full' | 'Delta' = 'Full'): FeedAsset => ({ Version, Type, FileName: `${Version}-${Type}` });

test('a version names its day and counts its releases', () => {
  expect(nextVersion({ Assets: [] }, new Date(2026, 11, 23))).toBe('2026.1223.0');
  expect(nextVersion({ Assets: [asset('2026.1223.0'), asset('2026.1223.10')] }, new Date(2026, 11, 23))).toBe('2026.1223.11');
  expect(nextVersion({ Assets: [asset('2026.1223.0')] }, new Date(2027, 0, 5))).toBe('2027.105.0');
});

test('a release joins the feed newest first, by number and not by text', () => {
  const live = { Assets: [asset('2027.105.0'), asset('2027.105.9')] };
  const merged = mergeFeeds(live, [asset('2027.105.10', 'Delta'), asset('2027.105.10')]);
  expect(merged.Assets.map((each) => each.FileName)).toEqual(['2027.105.10-Full', '2027.105.10-Delta', '2027.105.9-Full', '2027.105.0-Full']);
});
