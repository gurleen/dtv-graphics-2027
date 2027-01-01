/**
 * Runs the server as the installed app: opens the controller, answers the Tools page's App tab, and undoes an update
 * whose version cannot start. A failed start that this process sees is undone at once; one that kills the process is
 * undone the next time someone opens the app (`record.ts`).
 */

import { appendFileSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { clearAir, downloadDb, putInPlace, restore, sameSchema } from '@dtv/db';
import { type AppControl, type RunningServer, serve } from '@dtv/server';
import { openInBrowser, showProblem, whoIsOn } from './browser';
import { feedCommand } from './feeds';
import { APP, DATA, FILES, loadSettings, PACKAGES, RELEASES } from './paths';
import { plan, readRecord, type UpdateRecord, writeRecord } from './record';
import { createUpdater } from './updater';

const RECORD = join(DATA, 'update.json');
const BACKUPS = join(DATA, 'backups');

const log = (line: string) => appendFileSync(join(DATA, 'app.log'), `${new Date().toISOString()} ${APP.version} ${line}\n`);
const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function runApp({ restarted }: { readonly restarted: boolean }) {
  mkdirSync(DATA, { recursive: true });
  loadSettings();
  const port = Number(process.env.PORT ?? 8975);
  const dbPath = process.env.DTV_DB ?? join(DATA, 'dtv.sqlite');
  const controller = `http://localhost:${port}/`;

  const holder = await whoIsOn(port);
  if (holder === 'dtv') {
    log('already running, so this one opened the controller');
    openInBrowser(controller);
    return process.exit(0);
  }
  if (holder === 'other') {
    log(`port ${port} is taken`);
    showProblem(DATA, 'DTV Graphics did not start', [`Another program uses port ${port}. Close it, or set another PORT in ${join(DATA, 'dtv.env')}, then open DTV Graphics again.`]);
    return process.exit(1);
  }

  const updater = createUpdater({ app: APP, feed: process.env.DTV_UPDATE_URL ?? RELEASES, packages: PACKAGES, previous: join(DATA, 'previous') });
  let record = readRecord(RECORD);
  const save = (next: UpdateRecord) => writeRecord(RECORD, (record = next));

  /** Puts the version before this one back once this process ends, with its database if this one changed the schema. */
  async function putBack(notice: string) {
    await updater.installKept();
    if (record?.to !== APP.version) return;
    if (!sameSchema(dbPath, record.backup)) {
      restore(dbPath, record.backup, BACKUPS);
      log(`restored ${record.backup}`);
      notice += ` The database is back as it was before ${APP.version}; what ${APP.version} wrote is in the newest pre-restore file in ${BACKUPS}.`;
    }
    save({ ...record, state: 'undone', served: false, notice });
  }

  async function undo(reason: string): Promise<never> {
    log(`undoing ${APP.version}: ${reason}`);
    try {
      await putBack(`Version ${APP.version} did not start, so ${record!.from} is back. ${reason}`);
    } catch (error) {
      log(`could not undo: ${messageOf(error)}`);
      showProblem(DATA, 'DTV Graphics did not start', [reason, `The version before could not be put back: ${messageOf(error)}`, `Install version ${record!.from} again with its Setup file. The show's data stays in ${DATA}.`]);
      process.exit(1);
    }
    process.exit(0);
  }

  const step = plan(record, APP.version);
  if (step === 'undo' && isAlive(record!.pid!)) {
    // Someone opened the app again while the new version was still starting: that start gets its time.
    for (let waited = 0; waited < 30_000; waited += 500) {
      if ((await whoIsOn(port)) === 'dtv') {
        openInBrowser(controller);
        return process.exit(0);
      }
      await Bun.sleep(500);
    }
  }
  if (step === 'undo') await undo('It stopped without a message while starting.');
  if (step === 'trial') save({ ...record!, pid: process.pid });

  let server: RunningServer;
  const control = createControl();
  const start = () =>
    serve({
      port,
      db: { path: dbPath, backups: BACKUPS },
      assets: join(FILES, 'assets'),
      riv: join(FILES, 'riv'),
      headshotCache: join(DATA, 'headshots'),
      liveTarget: join(DATA, 'live-view.json'),
      outOfTown: join(DATA, 'out-of-town.json'),
      feedCommand,
      app: control,
    });
  try {
    server = await start();
  } catch (error) {
    log(`failed to start: ${error instanceof Error ? error.stack : String(error)}`);
    if (step === 'trial') await undo(messageOf(error));
    // The version before, on a database the undone one kept writing: its schema matches, but a row may hold a value
    // this version does not know. Its own backup always opens.
    const own = record?.state === 'undone' && record.from === APP.version && !record.served ? record : null;
    try {
      if (!own) throw error;
      restore(dbPath, own.backup, BACKUPS);
      server = await start();
      save({ ...own, notice: `${own.notice ?? ''} The database is back as it was before ${own.to}, because ${APP.version} could not read what ${own.to} wrote. That is in the newest pre-restore file in ${BACKUPS}.` });
    } catch (failure) {
      showProblem(DATA, 'DTV Graphics did not start', [messageOf(failure), `The log is ${join(DATA, 'app.log')}. The database's backups are in ${BACKUPS}.`]);
      return process.exit(1);
    }
  }
  log(`serving on ${server.port}`);
  const undone = record?.state === 'undone' && record.from === APP.version;
  if (undone && restarted) openInBrowser(`${controller}#/tools/app`);
  else if (!restarted) openInBrowser(controller);
  if (record && !record.served && (step === 'trial' || undone)) save({ ...record, served: true });

  /** Lets the call that asked for it answer, then stops the server and ends the process. */
  function end(reason: string, last?: (backup: string) => void) {
    setTimeout(async () => {
      try {
        const saved = await server.stop(reason);
        last?.(saved);
        log(`stopped: ${reason}`);
        process.exit(0);
      } catch (error) {
        log(`stopping failed: ${error instanceof Error ? error.stack : String(error)}`);
        process.exit(1);
      }
    }, 200);
  }
  process.on('SIGINT', () => end('shutdown'));
  process.on('SIGTERM', () => end('shutdown'));

  function createControl(): AppControl {
    let state = { task: null, progress: null, available: null, downloaded: false, checkedAt: null, pulledAt: null } as Pick<
      ReturnType<AppControl['status']>,
      'task' | 'progress' | 'available' | 'downloaded' | 'checkedAt' | 'pulledAt'
    >;
    /** How the last pull went; until the next start it stands in for the update's notice. */
    let pullNotice: string | null = null;
    const listeners = new Set<() => void>();
    const set = (patch: Partial<typeof state>) => {
      state = { ...state, ...patch };
      for (const listener of listeners) listener();
    };
    const during = async (task: 'checking' | 'downloading' | 'installing' | 'pulling', run: () => Promise<void>) => {
      set({ task, progress: task === 'downloading' || task === 'pulling' ? 0 : null });
      try {
        await run();
        // An install keeps its task until the process ends, and a pull until the new database serves.
        if (task !== 'installing' && task !== 'pulling') set({ task: null, progress: null });
      } catch (error) {
        log(`${task} failed: ${messageOf(error)}`);
        set({ task: null, progress: null });
        throw error;
      }
    };
    return {
      status: () => {
        const kept = updater.kept();
        return { ...state, version: APP.version, data: DATA, previous: kept === APP.version ? null : kept, notice: pullNotice ?? (record?.from === APP.version && record.state === 'undone' ? record.notice : null) };
      },
      onChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      check: () =>
        during('checking', async () => {
          const available = await updater.check();
          set({ available, downloaded: false, checkedAt: Date.now() });
        }),
      download: () =>
        during('downloading', async () => {
          await updater.download((progress) => set({ progress }));
          set({ downloaded: true });
        }),
      install: () =>
        during('installing', async () => {
          const to = state.available;
          if (!to || !state.downloaded) throw new Error('Download the update first');
          updater.installDownloaded();
          end('pre-update', (backup) => save({ from: APP.version, to, backup, state: 'installed', served: false, pid: null, notice: null }));
        }),
      goBack: () =>
        during('installing', async () => {
          const previous = updater.kept();
          if (!previous || previous === APP.version) throw new Error('No earlier version is kept on this machine');
          setTimeout(async () => {
            try {
              await server.stop('pre-rollback');
              await putBack(`An operator went back from ${APP.version} to ${previous}.`);
              log(`stopped: going back to ${previous}`);
              process.exit(0);
            } catch (error) {
              log(`going back failed: ${messageOf(error)}`);
              showProblem(DATA, 'DTV Graphics stopped', [`Going back failed: ${messageOf(error)}`, 'Open DTV Graphics again to keep running this version.']);
              process.exit(1);
            }
          }, 200);
        }),
      pullDatabase: (mayStop) =>
        during('pulling', async () => {
          const pulled = await downloadDb(dbPath, (progress) => state.progress !== progress && set({ progress }));
          try {
            mayStop();
            clearAir(pulled.file);
          } catch (error) {
            rmSync(pulled.file, { force: true });
            throw error;
          }
          set({ task: 'replacing', progress: null });
          setTimeout(async () => {
            try {
              const before = await server.stop('pre-pull');
              try {
                putInPlace(dbPath, pulled.file);
                server = await start();
                const uploaded = pulled.uploadedAt ? `, uploaded ${pulled.uploadedAt.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : '';
                pullNotice = `Pulled the shared database${uploaded}. The one it replaced is ${before}.`;
                set({ task: null, pulledAt: Date.now() });
              } catch (error) {
                log(`the pulled database failed: ${messageOf(error)}\n${error instanceof Error ? error.stack : ''}`);
                const copy = `${dbPath}.restore`;
                copyFileSync(before, copy);
                putInPlace(dbPath, copy);
                server = await start();
                pullNotice = `The pulled database could not be used, so the one before is back. The reason is in ${join(DATA, 'app.log')}.`;
                set({ task: null });
              }
              log(pullNotice);
            } catch (error) {
              log(`pulling stopped the app: ${messageOf(error)}`);
              showProblem(DATA, 'DTV Graphics stopped', [`Pulling the database failed: ${messageOf(error)}`, `Open DTV Graphics again. The database's backups are in ${BACKUPS}.`]);
              process.exit(1);
            }
          }, 200);
        }),
      quit: async () => end('shutdown'),
    };
  }
}
