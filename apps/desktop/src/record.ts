/**
 * What the app remembers about its last update, in `<data>/update.json`, so a version that cannot start is undone by
 * the next process instead of leaving the show machine with nothing. `plan` decides; `main.ts` acts.
 */

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface UpdateRecord {
  /** The version that was replaced, and the one that replaced it. */
  readonly from: string;
  readonly to: string;
  /** The database as `from` left it. */
  readonly backup: string;
  /**
   * `installed`: `to` replaced `from`. `undone`: `from` was put back, because `to` did not start or an operator went back.
   */
  readonly state: 'installed' | 'undone';
  /** Whether the version this record left in place has served since. */
  readonly served: boolean;
  /** The process making the first start of `to`; null before it. */
  readonly pid: number | null;
  /** For the operator, once the app runs again. */
  readonly notice: string | null;
}

export const readRecord = (file: string): UpdateRecord | null => {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as UpdateRecord;
  } catch {
    return null;
  }
};

/** Replaces the file in one step, so a crash leaves the old record or the new one. */
export function writeRecord(file: string, record: UpdateRecord) {
  writeFileSync(`${file}.new`, JSON.stringify(record, null, 2));
  renameSync(`${file}.new`, file);
}

/**
 * What a starting app does first. `undo`: this version's last start died without a word, so do not try it again.
 * `trial`: this is a new version's first start, and a failure undoes it. `start`: nothing is owed.
 */
export function plan(record: UpdateRecord | null, version: string): 'start' | 'trial' | 'undo' {
  if (record?.to !== version || record.state !== 'installed' || record.served) return 'start';
  return record.pid === null ? 'trial' : 'undo';
}
