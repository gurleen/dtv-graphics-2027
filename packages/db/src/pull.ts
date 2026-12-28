/** Takes the shared copy of the database, which `bun run db:push` uploads, in two steps: download and check, then swap. */

import { Database } from 'bun:sqlite';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { DOC_MIGRATIONS } from './migrate';
import { TABLES } from './schema';

export const DB_KEY = 'dtv.sqlite';

/** The public URL of the bucket `db:push` uploads to; `DTV_DB_ORIGIN` overrides it. */
export const dbUrl = () => `${(process.env.DTV_DB_ORIGIN || 'https://pub-80c21300152e43be9c3d1b41cf8aba59.r2.dev').replace(/\/$/, '')}/${DB_KEY}`;

/** Why `file` cannot serve as the database, or null. */
function problemWith(file: string): string | null {
  let db: Database | null = null;
  try {
    db = new Database(file, { readonly: true });
    const check = db.query<{ quick_check: string }, []>('PRAGMA quick_check').get()?.quick_check;
    if (check !== 'ok') return `it is not a sound SQLite file: ${check}`;
    const tables = new Set(db.query<{ name: string }, []>(`SELECT name FROM sqlite_schema WHERE type = 'table'`).all().map((row) => row.name));
    if (!TABLES.some((table) => tables.has(table.table))) return 'it is not a DTV database';
    const version = db.query<{ user_version: number }, []>('PRAGMA user_version').get()!.user_version;
    if (version > Math.max(...DOC_MIGRATIONS.map((migration) => migration.version))) return 'a newer version of DTV Graphics wrote it. Update this one first';
    return null;
  } catch (error) {
    return `it is not a sound SQLite file: ${(error as Error).message}`;
  } finally {
    db?.close();
  }
}

export interface Download {
  /** The checked file, beside the database it is for. */
  readonly file: string;
  readonly url: string;
  /** When it was uploaded, if the bucket says. */
  readonly uploadedAt: Date | null;
}

/** Downloads the shared database to a file beside `path`, and throws unless it is whole and this code can open it. */
export async function downloadDb(path: string, progress: (percent: number) => void = () => {}): Promise<Download> {
  const url = dbUrl();
  const file = `${path}.pull`;
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10 * 60_000) });
    if (!response.ok || !response.body) throw new Error(`${url} answered ${response.status}`);
    const size = Number(response.headers.get('content-length'));
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let got = 0;
    for await (const chunk of response.body) {
      chunks.push(chunk);
      got += chunk.length;
      if (size) progress(Math.min(100, Math.floor((got / size) * 100)));
    }
    await Bun.write(file, new Blob(chunks));
    const problem = problemWith(file);
    if (problem) throw new Error(`The database at ${url} cannot be used: ${problem}`);
    const modified = response.headers.get('last-modified');
    return { file, url, uploadedAt: modified ? new Date(modified) : null };
  } catch (error) {
    rmSync(file, { force: true });
    throw error;
  }
}

/** Takes every graphic off program and preview in a database file nothing has open, so serving it puts nothing on air. */
export function clearAir(file: string) {
  const db = new Database(file);
  try {
    if (db.query(`SELECT 1 FROM sqlite_schema WHERE name = 'show_state'`).get()) {
      db.run(`UPDATE show_state SET doc = json_set(doc, '$.program', json('{}'), '$.previews', json('{}'))`);
    }
  } finally {
    db.close();
  }
}

/** Moves `from` into the place of the closed database at `path`, without the old file's log. */
export function putInPlace(path: string, from: string) {
  if (!existsSync(from)) throw new Error(`${from} is gone`);
  for (const stale of ['-wal', '-shm']) rmSync(`${path}${stale}`, { force: true });
  renameSync(from, path);
}
