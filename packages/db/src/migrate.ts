import { ENTITIES, ENTITY_KINDS, type EntityKind, Lock, parseEntity } from '@dtv/domain';
import { backup } from './backup';
import type { Db } from './db';
import { TABLES, type TableSql } from './schema';

/**
 * A document change a schema default cannot absorb, such as a rename. An added field needs
 * no migration: every load parses each document and the default fills it in.
 * `PRAGMA user_version` records the last one applied.
 */
export interface DocMigration {
  readonly version: number;
  readonly kind: EntityKind;
  readonly up: (doc: unknown) => unknown;
  /** Fields `up` renames, old name to new, so each row's locks follow them. */
  readonly renames?: Readonly<Record<string, string>>;
  /** Fields `up` removes, so each row's lock on one goes with it. */
  readonly drops?: readonly string[];
  /**
   * Work beyond one document, in the same transaction and before any row moves, so it reads
   * the stored documents as they were: checks across rows, and tables that are not entities.
   * It throws to refuse the migration.
   */
  readonly before?: (db: Db) => void;
}

/** The migration for a rename: the document's field and the row's lock on it both move. */
export const renameField = (version: number, kind: EntityKind, from: string, to: string): DocMigration => ({
  version,
  kind,
  up: (doc) => {
    if (doc === null || typeof doc !== 'object' || !(from in doc)) return doc;
    const { [from]: value, ...rest } = doc as Record<string, unknown>;
    return { ...rest, [to]: value };
  },
  renames: { [from]: to },
});

/**
 * Version 1 gives each lock its author: before it a lock was a bare field name. The
 * documents do not change; sending every row through `migrateRow` rewrites its locks.
 */
const lockAuthors = ENTITY_KINDS.map((kind): DocMigration => ({ version: 1, kind, up: (doc) => doc }));

interface StoredShow {
  readonly id: string;
  readonly gameId: string | null;
  readonly crew: unknown;
  readonly rundown: unknown;
}

/**
 * Version 2 makes a show its game's broadcast: keyed by the game's id, with no name or game
 * field. A show with no game, or two shows on one game, cannot be rekeyed without losing one,
 * so the migration refuses and names them. The show state then names the active game.
 */
const showIsGame: DocMigration = {
  version: 2,
  kind: 'show',
  up: (doc) => {
    const { gameId, crew, rundown } = doc as StoredShow;
    return { id: gameId, crew, rundown };
  },
  drops: ['name', 'gameId'],
  before: (db) => {
    const shows = db.sqlite.query<{ doc: string }, []>('SELECT doc FROM shows ORDER BY id').all().map((row) => JSON.parse(row.doc) as StoredShow);
    const gameless = shows.filter((show) => show.gameId === null);
    if (gameless.length) throw new Error(`shows with no game cannot become a game's show: ${gameless.map((show) => show.id).join(', ')}`);
    const byGame = new Map<string, StoredShow[]>();
    for (const show of shows) byGame.set(show.gameId!, [...(byGame.get(show.gameId!) ?? []), show]);
    const shared = [...byGame.values()].filter((group) => group.length > 1);
    if (shared.length) {
      throw new Error(`games with more than one show: ${shared.map((group) => `${group[0]!.gameId} (${group.map((show) => show.id).join(', ')})`).join('; ')}`);
    }
    const state = db.sqlite.query<{ doc: string }, []>('SELECT doc FROM show_state WHERE id = 1').get();
    if (!state) return;
    const { showId, ...rest } = JSON.parse(state.doc) as { showId?: string | null };
    const gameId = shows.find((show) => show.id === showId)?.gameId ?? null;
    db.sqlite.run('UPDATE show_state SET doc = ? WHERE id = 1', [JSON.stringify({ gameId, ...rest })]);
  },
};

export const DOC_MIGRATIONS: readonly DocMigration[] = [...lockAuthors, showIsGame];

export interface MigrationReport {
  readonly created: readonly string[];
  readonly rebuilt: readonly string[];
  readonly docMigrations: readonly number[];
  readonly backup: string | null;
}

const storedColumns = (db: Db, table: string) =>
  db.sqlite
    .query<{ name: string; hidden: number }, []>(`PRAGMA table_xinfo("${table}")`)
    .all()
    .filter((column) => column.hidden === 0)
    .map((column) => column.name);

interface Row {
  readonly id: string;
  readonly doc: string;
  readonly seq: number;
  readonly locked: string;
}

/** A lock from before version 1 is a bare field name, with no author. */
const storedLock = (lock: unknown): Lock => (typeof lock === 'string' ? { field: lock, actor: null, at: null } : Lock.parse(lock));

/** A row through `migrations` in order: its document reshaped and checked, its locks renamed or dropped, its id the document's. */
function migrateRow(kind: EntityKind, migrations: readonly DocMigration[], row: Row): Row {
  let doc: unknown = JSON.parse(row.doc);
  let locks = (JSON.parse(row.locked) as unknown[]).map(storedLock);
  for (const migration of migrations) {
    doc = migration.up(doc);
    locks = locks
      .filter((lock) => !migration.drops?.includes(lock.field))
      .map((lock) => ({ ...lock, field: migration.renames?.[lock.field] ?? lock.field }));
  }
  const entity = parseEntity(kind, doc);
  return { ...row, id: entity.id, doc: JSON.stringify(entity), locked: JSON.stringify(locks) };
}

/** SQLite's documented rebuild. `reshape` rewrites each row on the way, so generated columns read the new documents. */
function rebuild(db: Db, table: TableSql, reshape: ((row: Row) => Row) | null) {
  const staging = `${table.table}_new`;
  db.sqlite.run(table.create.replace(`CREATE TABLE "${table.table}"`, `CREATE TABLE "${staging}"`));
  if (reshape) {
    const insert = db.sqlite.prepare(`INSERT INTO "${staging}" (id, doc, seq, locked) VALUES (?, ?, ?, ?)`);
    try {
      for (const row of db.sqlite.query<Row, []>(`SELECT id, doc, seq, locked FROM "${table.table}"`).all()) {
        const next = reshape(row);
        insert.run(next.id, next.doc, next.seq, next.locked);
      }
    } finally {
      // An unfinalized statement keeps the file open after close(), which Windows will not delete.
      insert.finalize();
    }
  } else {
    const kept = new Set(storedColumns(db, table.table));
    const shared = storedColumns(db, staging)
      .filter((name) => kept.has(name))
      .join(', ');
    db.sqlite.run(`INSERT INTO "${staging}" (${shared}) SELECT ${shared} FROM "${table.table}"`);
  }
  db.sqlite.run(`DROP TABLE "${table.table}"`);
  db.sqlite.run(`ALTER TABLE "${staging}" RENAME TO "${table.table}"`);
  for (const index of table.indexes) db.sqlite.run(index);
}

/**
 * Brings the file to the schema the code expects. It compares each table's SQL and
 * indexes with what the code derives and rebuilds only the tables that differ, so a
 * second run does nothing, and a crashed run (one transaction) is redone by the next.
 * A backup comes first whenever existing data will be rewritten.
 */
export function migrate(
  db: Db,
  options: { readonly backupDir: string; readonly migrations?: readonly DocMigration[] },
): MigrationReport {
  const migrations = [...(options.migrations ?? DOC_MIGRATIONS)].sort((a, b) => a.version - b.version);
  const tables = new Map(
    db.sqlite.query<{ name: string; sql: string }, []>(`SELECT name, sql FROM sqlite_schema WHERE type = 'table'`).all().map((row) => [row.name, row.sql]),
  );
  const indexesOf = (table: string) =>
    db.sqlite
      .query<{ sql: string }, [string]>(`SELECT sql FROM sqlite_schema WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY sql`)
      .all(table)
      .map((row) => row.sql);

  const fresh = TABLES.every((table) => !tables.has(table.table));
  const create = TABLES.filter((table) => !tables.has(table.table));
  const rebuilt = TABLES.filter(
    (table) => tables.has(table.table) && (tables.get(table.table) !== table.create || indexesOf(table.table).join('\n') !== [...table.indexes].sort().join('\n')),
  );
  const version = db.sqlite.query<{ user_version: number }, []>('PRAGMA user_version').get()!.user_version;
  const latest = Math.max(version, ...migrations.map((migration) => migration.version));
  const pending = fresh ? [] : migrations.filter((migration) => migration.version > version);

  if (!create.length && !rebuilt.length && !pending.length) return { created: [], rebuilt: [], docMigrations: [], backup: null };
  const backupFile = rebuilt.length || pending.length ? backup(db, options.backupDir, 'pre-migrate') : null;

  // Foreign keys cannot be switched inside a transaction, and a rebuild drops tables others reference.
  db.sqlite.run('PRAGMA foreign_keys = OFF');
  try {
    db.sqlite.transaction(() => {
      for (const table of create) {
        db.sqlite.run(table.create);
        for (const index of table.indexes) db.sqlite.run(index);
      }
      for (const migration of pending) migration.before?.(db);
      const reshapes = new Map<string, (row: Row) => Row>(
        ENTITY_KINDS.flatMap((kind) => {
          const own = pending.filter((migration) => migration.kind === kind);
          return own.length ? [[ENTITIES[kind].table, (row: Row) => migrateRow(kind, own, row)] as const] : [];
        }),
      );
      for (const table of rebuilt) rebuild(db, table, reshapes.get(table.table) ?? null);
      const rebuiltNames = new Set(rebuilt.map((table) => table.table));
      for (const [table, reshape] of reshapes) {
        if (rebuiltNames.has(table)) continue;
        const update = db.sqlite.prepare(`UPDATE "${table}" SET id = ?, doc = ?, locked = ? WHERE id = ?`);
        try {
          for (const row of db.sqlite.query<Row, []>(`SELECT id, doc, seq, locked FROM "${table}"`).all()) {
            const next = reshape(row);
            update.run(next.id, next.doc, next.locked, row.id);
          }
        } finally {
          update.finalize();
        }
      }
      db.sqlite.run(`PRAGMA user_version = ${latest}`);
      const dangling = db.sqlite.query<{ table: string; parent: string }, []>('PRAGMA foreign_key_check').all();
      if (dangling.length) {
        throw new Error(`migrate left ${dangling.length} dangling references, first ${dangling[0]!.table} -> ${dangling[0]!.parent}`);
      }
    })();
  } finally {
    db.sqlite.run('PRAGMA foreign_keys = ON');
  }
  return {
    created: create.map((table) => table.table),
    rebuilt: rebuilt.map((table) => table.table),
    docMigrations: [...new Set(pending.map((migration) => migration.version))],
    backup: backupFile,
  };
}
