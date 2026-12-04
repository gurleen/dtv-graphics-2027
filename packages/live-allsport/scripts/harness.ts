/** What the proofs share: a real server on a scratch database, a connection to it, and the feed tool on a pretend console. */

import { connect, first } from '@dtv/api';
import { type GameId, type GameLive, indexWorld, type World } from '@dtv/domain';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type FakeConsole, openConsole } from './console';

export const ROOT = resolve(import.meta.dir, '../../..');

export const log = (message: string) => console.log(`prove: ${message}`);

export type Api = ReturnType<typeof connect>['api'];

export function createHarness(port: number) {
  const url = `ws://localhost:${port}/rpc`;
  const dir = mkdtempSync(join(tmpdir(), 'allsport-prove-'));
  const children: Bun.Subprocess[] = [];
  const consoles: FakeConsole[] = [];

  return {
    url,
    /** Starts the server on a seeded scratch database and returns a connection and the world once it answers. */
    async startServer() {
      children.push(
        Bun.spawn(['bun', 'apps/server/src/main.ts', '--seed'], {
          cwd: ROOT,
          env: { ...process.env, DTV_DB: join(dir, 'dtv.sqlite'), PORT: String(port) },
          stdout: 'ignore',
          stderr: 'inherit',
        }),
      );
      const { api, close } = connect({ url, client: 'prove' });
      for (let attempt = 0; ; attempt++) {
        try {
          const world: World = indexWorld(await first((signal) => api.data.watch(undefined, { signal })));
          return { api, close, world };
        } catch (error) {
          if (attempt > 40) throw error;
          await Bun.sleep(250);
        }
      }
    },
    async openConsole() {
      const fake = await openConsole();
      consoles.push(fake);
      return fake;
    },
    /** Runs the feed tool on `console` with extra arguments; its output lines collect in `output`. */
    startTool(args: readonly string[]) {
      const tool = Bun.spawn(['bun', 'packages/live-allsport/src/main.ts', ...args, `--server=${url}`], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
      children.push(tool);
      const output: string[] = [];
      for (const stream of [tool.stdout, tool.stderr]) {
        void (async () => {
          for await (const chunk of stream.pipeThrough(new TextDecoderStream())) output.push(...chunk.split('\n').filter(Boolean));
        })();
      }
      return { tool, output };
    },
    /** Waits for a `game.watch` value that `ok` accepts, within `withinMs`. */
    async until<Live extends GameLive>(api: Api, game: GameId, what: string, narrow: (live: GameLive) => live is Live, ok: (live: Live) => boolean, withinMs = 10_000) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), withinMs);
      let last: GameLive | undefined;
      try {
        for await (const live of await api.game.watch({ game }, { signal: controller.signal })) {
          last = live;
          if (narrow(live) && ok(live)) return live;
        }
      } catch {
        // The deadline aborted the stream.
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
      throw new Error(`timed out waiting for ${what}; last state ${JSON.stringify(last)}`);
    },
    /** Runs `main`, reports PASS or FAIL, cleans up and exits. */
    async run(main: () => Promise<void>) {
      try {
        await main();
        log('PASS');
      } catch (error) {
        console.error(error);
        log('FAIL');
        process.exitCode = 1;
      } finally {
        for (const fake of consoles) fake.close();
        for (const child of children) child.kill();
        await Promise.all(children.map((child) => child.exited));
        rmSync(dir, { recursive: true, force: true });
        process.exit(process.exitCode ?? 0);
      }
    },
  };
}

