import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import { backup } from './backup';
import { openDb } from './db';

/** What `migrate` compares and stamps: the last document migration, and the SQL of every table and index. */
function schemaOf(file: string): string {
  const db = openDb(file);
  try {
    const version = db.sqlite.query('PRAGMA user_version').get();
    const sql = db.sqlite.query('SELECT type, name, sql FROM sqlite_schema ORDER BY type, name').all();
    return JSON.stringify([version, sql]);
  } finally {
    db.sqlite.close();
  }
}

/** Whether the code that wrote one file can open the other: a migration ran on neither or both. */
export const sameSchema = (a: string, b: string): boolean => schemaOf(a) === schemaOf(b);

/** Puts `from`, a backup, in place of the closed database at `path`, which it first backs up with the reason `pre-restore`. */
export function restore(path: string, from: string, backups: string): void {
  if (!existsSync(from)) throw new Error(`the backup ${from} is gone`);
  if (existsSync(path)) {
    const db = openDb(path);
    try {
      backup(db, backups, 'pre-restore');
    } finally {
      db.sqlite.close();
    }
  }
  const copy = `${path}.restore`;
  copyFileSync(from, copy);
  for (const stale of ['-wal', '-shm']) rmSync(`${path}${stale}`, { force: true });
  renameSync(copy, path);
}
