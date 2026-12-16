import { expect, test } from 'bun:test';
import { CAP, INFO, infoColumnWidth, MAX_WIDTH, PLAYER, playerFactWidth, shareOf } from './slider_fit';
import { textWidth } from './zuume';

test('lines that all fit may take the whole room, so a hair of rounding never shrinks one', () => {
  expect(shareOf([300, 200], 600)).toBe(600);
  expect(shareOf([], 600)).toBe(600);
});

test('short lines keep their width and the long ones split what is left', () => {
  expect(shareOf([100, 900, 800], 1000)).toBe(450);
  expect(shareOf([900, 900], 1000)).toBe(500);
});

test('a column takes the wider of its two lines, and a logo takes its cell from the room', () => {
  const venue = { headline: 'The Palestra', detail: 'Philadelphia, PA' };
  expect(infoColumnWidth([venue], false)).toBe(MAX_WIDTH - CAP - 2 * INFO.padding);
  expect(infoColumnWidth([venue], true)).toBe(MAX_WIDTH - CAP - 2 * INFO.padding - INFO.logoWidth);
});

test('three long names share the slab without passing its edge', () => {
  const names = ['Christopher Montgomery-Williams', 'Alexandria Featherstonehaugh', 'Maximilian Vandenberg'].map((headline) => ({ headline, detail: 'Play-by-Play' }));
  const widest = infoColumnWidth(names, false);
  const drawn = names.reduce((sum, { headline }) => sum + Math.min(widest, textWidth(headline, INFO.headlineSize)) + 2 * INFO.padding, 0);
  expect(drawn).toBeGreaterThan(MAX_WIDTH - CAP - 3);
  expect(drawn).toBeLessThanOrEqual(MAX_WIDTH - CAP);
});

test('a long name leaves its player’s facts less room', () => {
  const facts = [{ value: `6'4"`, label: 'Height' }, { value: '200 LBS', label: 'Weight' }, { value: 'San Juan Capistrano, CA', label: 'Hometown' }];
  const named = (lastName: string) => playerFactWidth({ firstName: 'Josh', lastName, jerseyNumber: '5', detail: 'Guard  ·  Junior' }, facts);
  const drawn = (widest: number, nameWidth: number) =>
    PLAYER.bustWidth + PLAYER.nameGap + nameWidth + PLAYER.nameEnd + facts.reduce((sum, { value }) => sum + Math.max(PLAYER.factMinWidth, Math.min(widest, textWidth(value, PLAYER.valueSize)) + 2 * PLAYER.factPadding), 0) + CAP;
  expect(named('Montgomery-Williams-Featherstonehaugh')).toBeLessThan(named('Reed'));
  expect(drawn(named('Montgomery-Williams-Featherstonehaugh'), PLAYER.nameMaxWidth)).toBeLessThanOrEqual(MAX_WIDTH);
});
