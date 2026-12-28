import { afterEach, beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearAir, downloadDb, migrate, openDb, putInPlace } from './index';

let dir: string;
let path: string;
let body: Uint8Array<ArrayBuffer> | null;
let server: ReturnType<typeof Bun.serve>;
const origin = process.env.DTV_DB_ORIGIN;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dtv-pull-'));
  path = join(dir, 'dtv.sqlite');
  body = null;
  server = Bun.serve({ port: 0, fetch: () => (body ? new Response(body, { headers: { 'last-modified': 'Sun, 27 Dec 2026 22:14:56 GMT' } }) : new Response('', { status: 404 })) });
  process.env.DTV_DB_ORIGIN = `http://localhost:${server.port}/`;
});
afterEach(async () => {
  if (origin === undefined) delete process.env.DTV_DB_ORIGIN;
  else process.env.DTV_DB_ORIGIN = origin;
  await server.stop(true);
  rmSync(dir, { recursive: true, force: true });
});

/** The bytes of a database, after `change`. */
function database(change = '') {
  const file = join(dir, 'shared.sqlite');
  const db = openDb(file);
  migrate(db, { backupDir: dir });
  if (change) db.sqlite.run(change);
  db.sqlite.run('PRAGMA journal_mode = DELETE');
  db.sqlite.close();
  const bytes = new Uint8Array(readFileSync(file));
  rmSync(file);
  return bytes;
}

test('a pulled database replaces the old file and its log, with nothing on air', async () => {
  body = database(`INSERT INTO show_state (id, doc, seq) VALUES (1, '{"gameId":"g","program":{"bug":{"id":"x"}},"previews":{"alex":{"card":{}}}}', 1)`);
  writeFileSync(path, 'old');
  writeFileSync(`${path}-wal`, 'old');
  const seen: number[] = [];
  const pulled = await downloadDb(path, (percent) => seen.push(percent));
  expect(pulled.uploadedAt?.toISOString()).toBe('2026-12-27T22:14:56.000Z');
  expect(seen.at(-1)).toBe(100);
  expect(readFileSync(path, 'utf8')).toBe('old');
  clearAir(pulled.file);
  putInPlace(path, pulled.file);
  expect(existsSync(`${path}-wal`)).toBe(false);
  const db = openDb(path);
  const { doc } = db.sqlite.query<{ doc: string }, []>('SELECT doc FROM show_state').get()!;
  db.sqlite.close();
  expect(JSON.parse(doc)).toEqual({ gameId: 'g', program: {}, previews: {} });
});

test('a download that cannot serve is refused and removed', async () => {
  const refusal = async (bytes: Uint8Array<ArrayBuffer> | null) => {
    body = bytes;
    const message = await downloadDb(path).then(() => null, (error: Error) => error.message);
    expect(existsSync(`${path}.pull`)).toBe(false);
    return message;
  };
  expect(await refusal(null)).toContain('answered 404');
  expect(await refusal(new TextEncoder().encode('<html>not a database</html>'.repeat(50)))).toContain('not a sound SQLite file');
  expect(await refusal(database('PRAGMA user_version = 99'))).toContain('newer version of DTV Graphics');
  expect(await refusal(database().subarray(0, 20_000))).toContain('not a sound SQLite file');
});
