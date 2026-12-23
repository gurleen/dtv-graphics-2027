import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, migrate, openDb, restore, sameSchema } from './index';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'dtv-restore-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const rows = (path: string) => {
  const db = openDb(path);
  const count = db.sqlite.query<{ n: number }, []>('SELECT count(*) AS n FROM journal').get()!.n;
  db.sqlite.close();
  return count;
};

test('a backup matches its database until a migration changes one, and restoring it keeps a copy of what it replaced', () => {
  const path = join(dir, 'dtv.sqlite');
  const backups = join(dir, 'backups');
  const db = openDb(path);
  migrate(db, { backupDir: backups });
  const saved = backup(db, backups, 'pre-update');
  db.sqlite.run(`INSERT INTO journal (at, actor, kind, payload) VALUES (0, 'test', 'data', '{}')`);
  db.sqlite.close();
  expect(sameSchema(path, saved)).toBe(true);

  const migrated = openDb(path);
  migrated.sqlite.run('PRAGMA user_version = 99');
  migrated.sqlite.close();
  expect(sameSchema(path, saved)).toBe(false);

  restore(path, saved, backups);
  expect(sameSchema(path, saved)).toBe(true);
  expect(rows(path)).toBe(0);
  const kept = readdirSync(backups).find((name) => name.endsWith('-pre-restore.sqlite'))!;
  expect(rows(join(backups, kept))).toBe(1);
});
