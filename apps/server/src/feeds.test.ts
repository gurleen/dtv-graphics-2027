import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GameId } from '@dtv/domain';
import { feedDrives, livePushConfigured, parseSerialComm, serialPorts } from './feeds';

let dev: string;
const touch = (...names: string[]) => names.forEach((name) => writeFileSync(join(dev, name), ''));

beforeEach(() => {
  dev = mkdtempSync(join(tmpdir(), 'dev-'));
  touch('cu.usbserial-1410', 'cu.Bluetooth-Incoming-Port', 'cu.debug-console', 'cu.usbmodem1', 'tty.usbserial-1410', 'ttyUSB0', 'ttyACM1', 'ttyS0', 'null');
});
afterEach(() => rmSync(dev, { recursive: true, force: true }));

test('macOS offers the call-out devices except Bluetooth and the debug console', () => {
  expect(serialPorts('darwin', dev)).toEqual([`${dev}/cu.usbmodem1`, `${dev}/cu.usbserial-1410`]);
});

test('Linux offers USB and ACM serial devices, and other systems none', () => {
  expect(serialPorts('linux', dev)).toEqual([`${dev}/ttyACM1`, `${dev}/ttyUSB0`]);
  expect(serialPorts('freebsd', dev)).toEqual([]);
});

test('Windows offers the registry COM ports in number order, except Bluetooth links', () => {
  const output = [
    '',
    'HKEY_LOCAL_MACHINE\\HARDWARE\\DEVICEMAP\\SERIALCOMM',
    '    \\Device\\Serial0    REG_SZ    COM3',
    '    \\Device\\BthModem1    REG_SZ    COM4',
    '    \\Device\\mxuport0    REG_SZ    COM10',
    '    \\Device\\VCP0    REG_SZ    COM1',
    '',
  ].join('\r\n');
  expect(parseSerialComm(output)).toEqual(['COM1', 'COM3', 'COM10']);
  expect(parseSerialComm('')).toEqual([]);
});

test('the live view feed needs both its URL and its token, and an empty one is unset', () => {
  const [LIVE_PUSH_URL, LIVE_PUSH_TOKEN] = ['https://x.dev/api/push', 'secret'];
  expect(livePushConfigured({ LIVE_PUSH_URL, LIVE_PUSH_TOKEN })).toBe(true);
  expect([livePushConfigured({}), livePushConfigured({ LIVE_PUSH_URL }), livePushConfigured({ LIVE_PUSH_URL, LIVE_PUSH_TOKEN: '' })]).toEqual([false, false, false]);
});

test('the AllSport feed drives basketball and wrestling games, StatCrew and the live view only basketball, and neither an unknown game', () => {
  const programs = { 'a/mbb': 'mbb', 'a/wr': 'wr' } as const;
  const world = { get: (_kind: 'game', id: GameId) => (id in programs ? { program: programs[id as keyof typeof programs] } : undefined) };
  const [basketball, wrestling, nobody] = [GameId.parse('a/mbb'), GameId.parse('a/wr'), GameId.parse('a/none')];
  expect([feedDrives(world, 'allsport', basketball), feedDrives(world, 'allsport', wrestling), feedDrives(world, 'allsport', nobody)]).toEqual([true, true, false]);
  for (const feed of ['statcrew', 'liveview'] as const) expect([feedDrives(world, feed, basketball), feedDrives(world, feed, wrestling)]).toEqual([true, false]);
});
