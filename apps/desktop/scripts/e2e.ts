/**
 * Installs the app the way the show machine gets it and updates it with a graphic on air. Runs on Windows (CI) and macOS.
 *
 *   bun apps/desktop/scripts/e2e.ts [--out=build/app/e2e]
 *
 * It uses its own app id, `DtvGraphicsTest`, so it never touches a real install, and removes the install and its data
 * when it ends. Ports 8995 to 8997. Needs the signed scenes, the .NET SDK and Playwright's Chromium.
 */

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
const INSTALL = WINDOWS ? join(local, ID) : join(out, 'install');
const EXE = WINDOWS ? join(INSTALL, 'current/dtv.exe') : join(INSTALL, `${TITLE}.app/Contents/MacOS/dtv`);
const DB = join(DATA, 'dtv.sqlite');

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

const trial = async (path: string) => (await fetch(`http://127.0.0.1:${PORT + 1}${path}`)).json() as Promise<unknown>;
const version = (want: string) => until(`version ${want}`, async () => (await trial('/version')) === want);

const cleanUp = () => {
  rmSync(DATA, { recursive: true, force: true });
  if (!WINDOWS) rmSync(join(homedir(), 'Library/Caches/velopack', ID), { recursive: true, force: true });
};

rmSync(out, { recursive: true, force: true });
cleanUp();
mkdirSync(releases, { recursive: true });
mkdirSync(DATA, { recursive: true });

const os = WINDOWS ? 'win' : 'mac';
await build({ version: '1.0.0', os, id: ID, title: TITLE, out: releases });
const setup = WINDOWS ? `${ID}-win-Setup.exe` : `${ID}-osx-Portable.zip`;
cpSync(join(releases, setup), join(out, setup));
say('packed 1.0.0');
await build({ version: '1.0.1', os, id: ID, title: TITLE, out: releases, prepare: (dir) => writeFileSync(join(dir, 'assets/version.txt'), '1.0.1') });
say('packed 1.0.1');

const served: string[] = [];
const feed = Bun.serve({
  port: FEED_PORT,
  hostname: '127.0.0.1',
  async fetch(request) {
    const name = new URL(request.url).pathname.slice(1);
    const file = Bun.file(join(releases, name));
    if (!(await file.exists())) return new Response('', { status: 404 });
    served.push(name);
    return new Response(file);
  },
});

writeFileSync(join(DATA, 'dtv.env'), `PORT=${PORT}\nDTV_UPDATE_URL=http://127.0.0.1:${FEED_PORT}\n`);
run(['bun', 'packages/db/scripts/db.ts', 'seed'], { DTV_DB: DB });
if (WINDOWS) run([join(out, setup), '--silent']);
else {
  mkdirSync(INSTALL, { recursive: true });
  run(['ditto', '-xk', join(out, setup), INSTALL]);
}
check(existsSync(EXE), `installed ${EXE}`);

const browser = await chromium.launch();
let connection: ReturnType<typeof connect> | null = null;
try {
  Bun.spawn([EXE], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' }).unref();
  await version('1.0.0');
  check(true, 'the installed app starts as 1.0.0');

  connection = connect({ url: `ws://localhost:${PORT}/rpc`, client: 'e2e' });
  const { api } = connection;
  let commands = 0;
  const command = (body: ShowCommand) => api.show.command({ id: CommandId.parse(`e2e-${++commands}`), command: body });
  const authority = async () => {
    const live = await first((signal) => api.game.watch({ game: GAME }, { signal }));
    return live.sport === 'basketball' ? live.authority.stats : null;
  };

  say(`serial ports: ${JSON.stringify(await api.tools.allsport.ports())}`);
  await command({ type: 'activate', game: GAME });
  await api.tools.statcrew.start({ file: join(ROOT, 'packages/live-statcrew/fixtures/bbgame.xml'), game: GAME });
  await until('the StatCrew feed to take the stats', async () => (await authority()) === 'statcrew');
  check(true, 'the StatCrew feed runs from the installed executable');

  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(`http://localhost:${PORT}/renderer`);
  await command({ type: 'air', operator, ref: CueRef.parse({ kind: 'free', graphic: 'basketball-v2/scorebug' }) });
  await page.waitForFunction("dtvRenderer.layers().bug.phase === 'on'", null, { timeout: 30_000 });
  await page.waitForTimeout(1_500);
  const before = await page.screenshot({ omitBackground: true, path: join(out, 'before.png') });

  await trial('/check');
  check((await trial('/download')) === 'ok', `downloaded 1.0.1 (${served.filter((name) => name.endsWith('.nupkg')).join(', ')})`);
  const applied = performance.now();
  await trial('/apply');
  await version('1.0.1');
  check(true, `updated to 1.0.1 with the feed running, back after ${Math.round(performance.now() - applied)} ms`);
  check((await (await fetch(`http://localhost:${PORT}/assets/version.txt`)).text()) === '1.0.1', 'the new version serves its own files');
  await until('the API to answer on the same connection', async () => await authority());
  check((await authority()) === 'operator', 'the feed handed the stats back before the update');
  await page.waitForTimeout(1_500);
  const after = await page.screenshot({ omitBackground: true, path: join(out, 'after.png') });
  check(before.equals(after) && loads === 1, `/renderer never reloaded and draws the same picture (${loads} load, ${before.length} and ${after.length} bytes)`);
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
  const pids = Bun.spawnSync(['pgrep', '-f', EXE]).stdout.toString().split('\n').filter(Boolean);
  for (const pid of pids) process.kill(Number(pid), 'SIGTERM');
  await Bun.sleep(1_500);
}
cleanUp();
console.log(failures.length ? `\n${failures.length} failed:\n${failures.join('\n')}` : '\nall checks hold');
process.exit(failures.length ? 1 : 0);
