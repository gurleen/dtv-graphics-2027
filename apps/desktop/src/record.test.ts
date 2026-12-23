import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plan, readRecord, type UpdateRecord, writeRecord } from './record';

const installed: UpdateRecord = { from: '1.0.0', to: '1.1.0', backup: '/b.sqlite', state: 'installed', served: false, pid: null, notice: null };

test('a new version gets one start; one that died without serving is undone', () => {
  expect(plan(null, '1.0.0')).toBe('start');
  expect(plan(installed, '1.1.0')).toBe('trial');
  expect(plan({ ...installed, pid: 12 }, '1.1.0')).toBe('undo');
  expect(plan({ ...installed, pid: 12, served: true }, '1.1.0')).toBe('start');
});

test('the record of another version says nothing about this one', () => {
  expect(plan({ ...installed, pid: 12 }, '1.0.0')).toBe('start');
  expect(plan({ ...installed, pid: 12 }, '1.2.0')).toBe('start');
  expect(plan({ ...installed, state: 'undone', pid: 12 }, '1.0.0')).toBe('start');
});

test('a record survives a write, and a damaged file reads as none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dtv-record-'));
  try {
    const file = join(dir, 'update.json');
    expect(readRecord(file)).toBeNull();
    writeRecord(file, installed);
    expect(readRecord(file)).toEqual(installed);
    writeFileSync(file, '{');
    expect(readRecord(file)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
