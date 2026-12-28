/**
 * Installs the app the way the show machine gets it, and takes it through an update, a way back, two versions that cannot
 * start, Quit and pulls of the shared database, from the Tools page. Runs on Windows (CI) and macOS.
 *
 *   bun apps/desktop/scripts/e2e.ts [--out=build/app/e2e]
 *
 * It uses its own app id, `DtvGraphicsTest`, so it never touches a real install, and removes the install and its data
 * when it ends. Ports 8995 and 8996. Needs the signed scenes, the .NET SDK and Playwright's Chromium.
 */

import { Database } from 'bun:sqlite';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { connect, first } from '@dtv/api';
import { GameId } from '@dtv/domain';
import { CommandId, CueRef, OperatorId, type ShowCommand } from '@dtv/playout';
import { chromium } from 'playwright';
import { build } from './build';

const ROOT = resolve(import.meta.dir, '../../..');
const WINDOWS = process.platform === 'win32';
const ID = 'DtvGraphicsTest';
const TITLE = 'DTV Graphics Test';
const FEED_PORT = 8995;
const PORT = 8996;
const GAME = GameId.parse('2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb');
const operator = OperatorId.parse('e2e');

const out = resolve(ROOT, process.argv.find((arg) => arg.startsWith('--out='))?.slice(6) ?? 'build/app/e2e');
const releases = join(out, 'releases');
const local = WINDOWS ? process.env.LOCALAPPDATA! : join(homedir(), 'Library/Application Support');
const DATA = join(local, `${ID}-data`);
const INSTALL = WINDOWS ? join(local, ID) : join(homedir(), 'Applications');
const EXE = WINDOWS ? join(INSTALL, 'current/dtv.exe') : join(INSTALL, `${TITLE}.app/Contents/MacOS/dtv`);
const DB = join(DATA, 'dtv.sqlite');
/** What `Pull database` downloads. */
const SHARED = join(out, 'shared.sqlite');

const failures: string[] = [];
const started = performance.now();
const say = (line: string) => console.log(`${((performance.now() - started) / 1000).toFixed(1).padStart(6)} s  ${line}`);
const check = (ok: boolean, what: string) => {
  say(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const run = (command: string[], env: Record<string, string> = {}) => {
  const result = Bun.spawnSync(command, { cwd: ROOT, env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' });
  if (!result.success) throw new Error(`${command.join(' ')} exited ${result.exitCode}:\n${result.stdout}${result.stderr}`);
};
const until = async <T>(what: string, read: () => Promise<T | null | undefined | false>, ms = 30_000): Promise<T> => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const value = await read().catch(() => null);
    if (value) return value;
    await Bun.sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
};

/** The app's process ids, without the feed tools it runs. */
const appPids = () => {
  const command = WINDOWS
    ? ['powershell', '-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq '${EXE}' -and $_.CommandLine -notlike '*feed:*' } | ForEach-Object { $_.ProcessId }`]
    : ['pgrep', '-f', `^${EXE}`];
  return Bun.spawnSync(command).stdout.toString().split(/\s+/).filter(Boolean).map(Number);
};
/** Opens the app as a person does; on macOS, through Finder's own launcher. */
const launch = () => Bun.spawn(WINDOWS ? [EXE] : ['open', join(INSTALL, `${TITLE}.app`)], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });

const cleanUp = () => {
  rmSync(DATA, { recursive: true, force: true });
  if (WINDOWS) return;
  rmSync(join(homedir(), 'Library/Caches/velopack', ID), { recursive: true, force: true });
  rmSync(join(INSTALL, `${TITLE}.app`), { recursive: true, force: true });
  Bun.spawnSync(['pkgutil', '--volume', homedir(), '--forget', `com.${ID}.${ID}`]);
};

rmSync(out, { recursive: true, force: true });
cleanUp();
mkdirSync(releases, { recursive: true });
mkdirSync(DATA, { recursive: true });

const os = WINDOWS ? 'win' : 'mac';
const setup = WINDOWS ? `${ID}-win-Setup.exe` : `${ID}-osx-Setup.pkg`;
const broken = join(out, 'broken');
await Promise.all([
  (async () => {
    await build({ version: '1.0.0', os, id: ID, title: TITLE, out: releases });
    cpSync(join(releases, setup), join(out, setup));
    await build({ version: '1.0.1', os, id: ID, title: TITLE, out: releases, prepare: (dir) => writeFileSync(join(dir, 'assets/version.txt'), '1.0.1') });
  })(),
  // Without its scenes the server refuses to start.
  build({ version: '1.0.2', os, id: ID, title: TITLE, out: broken, prepare: (dir) => rmSync(join(dir, 'riv'), { recursive: true }) }),
]);
say('packed 1.0.0, 1.0.1 and 1.0.2, which cannot start');

const served: string[] = [];
let serving = releases;
const feed = Bun.serve({
  port: FEED_PORT,
  hostname: '127.0.0.1',
  async fetch(request) {
    const name = new URL(request.url).pathname.slice(1);
    const file = Bun.file(name === 'dtv.sqlite' ? SHARED : join(serving, name));
    if (!(await file.exists())) return new Response('', { status: 404 });
    served.push(name);
    return new Response(file);
  },
});

writeFileSync(join(DATA, 'dtv.env'), `PORT=${PORT}\nDTV_UPDATE_URL=http://127.0.0.1:${FEED_PORT}\nDTV_NO_BROWSER=1\nDTV_DB_ORIGIN=http://127.0.0.1:${FEED_PORT}\n`);
run(['bun', 'packages/db/scripts/db.ts', 'seed'], { DTV_DB: DB });
const seeded = new Database(DB);
seeded.run('VACUUM INTO ?', [SHARED]);
seeded.close();
if (WINDOWS) run([join(out, setup), '--silent']);
else run(['installer', '-pkg', join(out, setup), '-target', 'CurrentUserHomeDirectory']);
check(existsSync(EXE), `installed ${EXE}`);

const browser = await chromium.launch();
let connection: ReturnType<typeof connect> | null = null;
try {
  launch().unref();
  connection = connect({ url: `ws://localhost:${PORT}/rpc`, client: 'e2e' });
  const { api } = connection;
  const app = () => first((signal) => api.app.watch(undefined, { signal: AbortSignal.any([signal, AbortSignal.timeout(2_000)]) }));
  const version = (want: string, ms = 30_000) => until(`version ${want}`, async () => ((await app()).version === want ? app() : null), ms);
  await version('1.0.0');
  check(true, 'the installed app starts as 1.0.0');

  let commands = 0;
  const command = (body: ShowCommand) => api.show.command({ id: CommandId.parse(`e2e-${++commands}`), command: body });
  const activeGame = async () => (await first((signal) => api.show.watch({ operator }, { signal }))).game?.id;
  const authority = async () => {
    const live = await first((signal) => api.game.watch({ game: GAME }, { signal }));
    return live.sport === 'basketball' ? live.authority.stats : null;
  };

  await api.tools.liveview.setTarget({ url: 'http://localhost:9', key: 'e2e-key' });
  say(`serial ports: ${JSON.stringify(await api.tools.allsport.ports())}`);
  await command({ type: 'activate', game: GAME });
  await api.tools.statcrew.start({ file: join(ROOT, 'packages/live-statcrew/fixtures/bbgame.xml'), game: GAME });
  await until('the StatCrew feed to take the stats', async () => (await authority()) === 'statcrew');
  check(true, 'the StatCrew feed runs from the installed executable');

  const obs = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  let loads = 0;
  obs.on('load', () => loads++);
  await obs.goto(`http://localhost:${PORT}/renderer`);
  await command({ type: 'air', operator, ref: CueRef.parse({ kind: 'free', graphic: 'basketball-v2/scorebug' }) });
  await obs.waitForFunction("dtvRenderer.layers().bug.phase === 'on'", null, { timeout: 30_000 });

  const controller = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await controller.addInitScript(`localStorage.setItem('dtv.operator', 'e2e')`);
  await controller.goto(`http://localhost:${PORT}/#/tools/app`);
  const button = (name: string) => controller.getByRole('button', { name, exact: true });
  const confirm = async (name: string) => {
    await button(name).click();
    await controller.getByRole('dialog', { name }).getByRole('button', { name, exact: true }).click();
  };
  const shoot = (name: string) => controller.screenshot({ path: join(out, `${name}.png`) });

  await button('Check for updates').click();
  await button('Download 1.0.1').click();
  await button('Install 1.0.1').waitFor({ timeout: 60_000 });
  check(true, `downloaded 1.0.1 during the show (${served.filter((name) => name.endsWith('.nupkg')).join(', ')})`);
  check(await button('Pull database').isDisabled(), 'Pull database waits while the scorebug is on program and StatCrew runs');
  const live = new Database(DB, { readonly: true });
  const onAir = JSON.parse(live.query<{ doc: string }, []>('SELECT doc FROM show_state').get()!.doc) as { gameId: string; program: object };
  live.close();
  check(await button('Install 1.0.1').isDisabled(), 'Install waits while the scorebug is on program and StatCrew runs');
  const refusal = await api.app.install().then(() => null, (error: { data?: { detail?: string } }) => error.data?.detail);
  check(refusal === 'A graphic is on program. StatCrew is running. Stop that first.', `the server refuses it too: ${refusal}`);
  await shoot('1-blocked');
  await api.tools.statcrew.stop();
  await command({ type: 'clearAll' });
  await until('Install to be allowed', async () => button('Install 1.0.1').isEnabled());
  check((await authority()) === 'operator' && loads === 1, 'with both stopped it is allowed');

  const applied = performance.now();
  await confirm('Install 1.0.1');
  await version('1.0.1');
  check(true, `updated to 1.0.1, back after ${Math.round(performance.now() - applied)} ms`);
  check((await (await fetch(`http://localhost:${PORT}/assets/version.txt`)).text()) === '1.0.1', 'the new version serves its own files');
  check((await activeGame()) === GAME, 'the show is as it was');
  const liveTarget = await api.tools.liveview.target();
  check(liveTarget.saved && liveTarget.hasKey && liveTarget.url === 'http://localhost:9/api/push', 'the live page URL and key outlive the update');
  await until('/renderer to load the new code', async () => loads === 2);
  check(true, '/renderer reloaded itself with nothing on air');
  await button('Updated to 1.0.1: reload this page').click();
  await button('Go back to 1.0.0').waitFor();
  check((await button('Updated to 1.0.1: reload this page').count()) === 0, 'an open controller says to reload, and does');
  await shoot('2-updated');

  const second = launch();
  const [running] = appPids();
  await second.exited;
  await until('the second one to end', async () => readFileSync(join(DATA, 'app.log'), 'utf8').includes('already running') && appPids().length === 1);
  check(appPids()[0] === running, 'opening the app again leaves the one that runs');

  await confirm('Go back to 1.0.0');
  await version('1.0.0');
  await until('the notice', async () => (await app()).notice);
  const back = await app();
  check(back.notice === 'An operator went back from 1.0.1 to 1.0.0.' && back.previous === null, `went back: ${back.notice}`);
  check((await activeGame()) === GAME, 'going back kept the database, as 1.0.1 did not change its layout');

  // A version that dies without a word on its first start, after its migration changed the database.
  await api.app.check();
  await api.app.download();
  await api.app.install();
  await version('1.0.1');
  await controller.goto(`http://localhost:${PORT}/#/tools/app`);
  await controller.reload();
  await confirm('Quit');
  await until('the app to end', async () => appPids().length === 0);
  check(true, 'Quit ends the app');
  await shoot('3-quit');
  const record = join(DATA, 'update.json');
  writeFileSync(record, JSON.stringify({ ...JSON.parse(readFileSync(record, 'utf8')), served: false, pid: 2_000_000_000 }));
  const file = new Database(DB);
  file.run('PRAGMA user_version = 99');
  file.close();
  launch().unref();
  await version('1.0.0');
  const restored = new Database(DB, { readonly: true });
  const schema = restored.query<{ user_version: number }, []>('PRAGMA user_version').get()!.user_version;
  restored.close();
  const undone = await until('the notice', async () => (await app()).notice);
  check(schema !== 99 && undone.includes('1.0.0 is back') && (await activeGame()) === GAME, `a silent death is undone at the next start, with the database: ${undone}`);

  serving = broken;
  await api.app.check();
  await api.app.download();
  await api.app.install();
  await until('1.0.2 to be undone', async () => (await app()).notice?.includes('1.0.2'), 45_000);
  const after = await app();
  check(after.version === '1.0.0' && (await activeGame()) === GAME, `1.0.2 could not start and was undone by itself: ${after.notice}`);
  await controller.reload();
  await controller.getByRole('alert').waitFor();
  await shoot('4-undone');

  // The shared database comes from a machine that had the scorebug on program for another game.
  const share = (gameId: unknown) => {
    const shared = new Database(SHARED);
    shared.run('INSERT INTO show_state (id, doc, seq) VALUES (1, ?, 1) ON CONFLICT (id) DO UPDATE SET doc = excluded.doc', [JSON.stringify({ ...onAir, gameId })]);
    shared.close();
  };
  const games = new Database(SHARED);
  const other = games.query<{ id: string }, [string]>('SELECT id FROM games WHERE id <> ? ORDER BY id').get(GAME)!.id;
  games.close();
  share(other);
  let reloads = 0;
  controller.on('load', () => reloads++);
  const pulling = performance.now();
  await confirm('Pull database');
  const pulled = await until('the pulled database', async () => ((await app()).pulledAt ? app() : null));
  check((await activeGame()) === other, `pulled the shared database, back after ${Math.round(performance.now() - pulling)} ms: ${pulled.notice}`);
  check(pulled.busy.length === 0 && Object.keys(onAir.program).length === 1, 'what was on program on the other machine stays off');
  const before = new Database(/is (\S.*\.sqlite)\.$/.exec(pulled.notice!)![1]!, { readonly: true });
  check(before.query<{ doc: string }, []>('SELECT doc FROM show_state').get()!.doc.includes(GAME), 'the database it replaced is kept');
  before.close();
  await until('the controller to reload', async () => reloads === 1);
  await controller.getByRole('alert').filter({ hasText: 'Pulled the shared database' }).waitFor();
  check(true, 'an open controller reloads itself');
  await shoot('5-pulled');

  share(5);
  await confirm('Pull database');
  const kept = await until('the old database to come back', async () => ((await app()).notice?.includes('could not be used') ? app() : null));
  check((await activeGame()) === other && kept.task === null && reloads === 1, `a database that cannot be served is undone: ${kept.notice}`);
  rmSync(SHARED);
  const missing = await api.app.pullDatabase().then(() => null, (error: { data?: { detail?: string } }) => error.data?.detail);
  check(Boolean(missing?.includes('answered 404')) && (await activeGame()) === other, `a failed download changes nothing: ${missing}`);
} catch (error) {
  check(false, String(error instanceof Error ? error.stack : error));
} finally {
  connection?.close();
  await browser.close();
  void feed.stop(true);
}

if (WINDOWS) {
  try {
    run([join(INSTALL, 'Update.exe'), 'uninstall', '--silent']);
    await until('the uninstall', async () => !existsSync(EXE));
    check(existsSync(DB), 'an uninstall removes the app and keeps the show database');
  } catch (error) {
    check(false, `uninstall: ${error}`);
  }
}
for (const log of [join(DATA, 'app.log'), join(INSTALL, 'velopack.log')]) if (existsSync(log)) say(`${log}\n${readFileSync(log, 'utf8').split('\n').slice(-60).join('\n')}`);
if (!WINDOWS) {
  for (const pid of appPids()) process.kill(pid, 'SIGTERM');
  await Bun.sleep(1_500);
}
cleanUp();
console.log(failures.length ? `\n${failures.length} failed:\n${failures.join('\n')}` : '\nall checks hold');
process.exit(failures.length ? 1 : 0);
