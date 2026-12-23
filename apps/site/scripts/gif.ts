#!/usr/bin/env bun
/**
 * A GIF of a graphic's take: its intro, each step, and its outro, as the renderer draws it.
 *
 *   bun run gif halftime-comeback
 *   bun run gif scorebug-starting-five first=home --hold=2
 *   bun run gif halftime-comeback side=left title="Biggest comeback since 2018" --alone
 *
 * The graphic is a registry id, with or without its package, or the scene's file name; run it with none
 * for the list. `name=value` sets one of its params over the entry's demo (JSON, or else text). It plays
 * against the seed's demo game, never the show database.
 *
 *   --out=<file>       default build/gifs/<name>.gif
 *   --fps=25           20, 25 and 50 play at exactly their speed in a GIF
 *   --hold=1.5         seconds each step stays up
 *   --width=1280       the most the GIF is wide
 *   --alone            leave the scorebug out, for a graphic that sits beside it
 *   --full             the whole frame, not cropped to the graphic
 *   --background=#4a5058
 *
 * It plays the signed scene in build/riv. A scene edited since is signed first, as `riv:build:app` does.
 * Media the renderer lays over a scene (a motion headshot) is not in the GIF.
 */

import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { GRAPHICS, parseCue } from '@dtv/graphics';
import { type AnyGraphic, entryOf } from '@dtv/playout';
import { chromium } from 'playwright';
import type { GifJob } from '../gif_job';
import { siteSportOf } from '../world';
import { demoWorld } from './demo_world';

const ROOT = resolve(import.meta.dir, '../../..');
const APP = join(ROOT, 'apps/site');
const HEADSHOT_ORIGIN = process.env.DTV_HEADSHOT_ORIGIN ?? 'https://pub-64b137d0bba74538ba1be1f9a07df1ce.r2.dev';
const started = performance.now();

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values: flags, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    fps: { type: 'string', default: '25' },
    hold: { type: 'string', default: '1.5' },
    width: { type: 'string', default: '1280' },
    background: { type: 'string', default: '#4a5058' },
    alone: { type: 'boolean', default: false },
    full: { type: 'boolean', default: false },
  },
});
const positive = (name: 'fps' | 'hold' | 'width') => {
  const value = Number(flags[name]);
  return value > 0 ? value : fail(`--${name} must be a number above 0, not ${flags[name]}`);
};
const [fps, hold, width] = [positive('fps'), positive('hold'), positive('width')];

// --- the graphic -------------------------------------------------------------------

const entries: readonly AnyGraphic[] = Object.values(GRAPHICS);
const stemOf = (entry: AnyGraphic) => entry.scene.file.replace(/\.rml$/, '');
const shortOf = (entry: AnyGraphic) => entry.id.slice(entry.id.indexOf('/') + 1);

const [wanted, ...settings] = positionals;
const list = () => entries.map((entry) => `  ${entry.id}`).join('\n');
if (!wanted) fail(`usage: bun run gif <graphic> [param=value...] [--out= --fps= --hold= --width= --alone --full --background=]\n${list()}`);
const named = [(each: AnyGraphic) => each.id === wanted, (each: AnyGraphic) => shortOf(each) === wanted, (each: AnyGraphic) => stemOf(each) === wanted.replace(/^.*\//, '').replace(/\.rml$/, '')]
  .map((matches) => entries.filter(matches))
  .find((found) => found.length);
if (!named) fail(`No graphic ${wanted}. Graphics:\n${list()}`);
if (named.length > 1) fail(`${wanted} is ${named.map((each) => each.id).join(' and ')}; name one in full`);
const entry = named[0]!;

const params = Object.fromEntries(
  settings.map((setting) => {
    const at = setting.indexOf('=');
    if (at < 1) fail(`${setting} is not param=value`);
    const text = setting.slice(at + 1);
    try {
      return [setting.slice(0, at), JSON.parse(text)];
    } catch {
      return [setting.slice(0, at), text];
    }
  }),
);
/** JSON turns the text field `leadFigure=15` into a number; the params as typed are the second try. */
const typed = Object.fromEntries(settings.map((setting) => [setting.slice(0, setting.indexOf('=')), setting.slice(setting.indexOf('=') + 1)]));

const world = await demoWorld();
const { gameId } = world.games[siteSportOf(entry)];
const demo = entry.demo as Record<string, unknown>;
const showsOf = () => {
  const attempts = [params, Object.fromEntries(Object.entries(params).map(([name, value]) => [name, typeof value === 'number' ? typed[name] : value]))];
  let error = '';
  for (const attempt of attempts) {
    const shows = world.snapshot.entities.show.map((show) => {
      if (show.id !== gameId) return show;
      return {
        ...show,
        rundown: show.rundown.map((cue) => {
          if (cue.graphic !== entry.id) return cue;
          const parsed = parseCue({ ...cue, params: { ...demo, ...attempt } });
          if (parsed.ok) {
            // A misspelled param would otherwise drop out in silence.
            const unknown = Object.keys(attempt).filter((name) => !(name in (parsed.cue.params as object)));
            if (unknown.length) fail(`${entry.id} has no param ${unknown.join(', ')}; it has ${Object.keys(parsed.cue.params as object).join(', ')}`);
            error = '';
            return parsed.cue;
          }
          error = parsed.error;
          return cue;
        }),
      };
    });
    if (!error) return shows;
  }
  return fail(error);
};
const snapshot = { ...world.snapshot, entities: { ...world.snapshot.entities, show: showsOf() } };

const bug = entry.site === 'with-scorebug' && !flags.alone ? entries.find((each) => each.site === 'scorebug' && siteSportOf(each) === siteSportOf(entry)) : undefined;
const job: GifJob = { graphic: entry.id, beside: bug?.id ?? null, fps, hold, width, tail: 0.4, full: flags.full, background: flags.background, world: { ...world, snapshot } };

// --- its signed scene --------------------------------------------------------------

const stems = [entry, ...(bug ? [bug] : [])].map(stemOf);
const bun = (script: string, ...args: string[]) => Bun.spawnSync(['bun', join(ROOT, 'scripts', script), ...args], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
const status = bun('riv_status.ts', ...stems);
if (status.exitCode !== 0) {
  console.log(`${status.stdout.toString().trim().replace(/; run .*/, '')}; signing`);
  const build = bun('build_riv.ts', '--app', ...stems);
  if (build.exitCode !== 0) fail(`${build.stdout}${build.stderr}`);
}

// --- the page and the encoder ------------------------------------------------------

const out = resolve(flags.out ?? join(ROOT, 'build/gifs', `${shortOf(entry)}.gif`));
await mkdir(dirname(out), { recursive: true });

const bundle = await Bun.build({ entrypoints: [join(APP, 'gif.ts')], target: 'browser', format: 'esm' });
if (!bundle.success) fail(bundle.logs.join('\n'));
const script = await bundle.outputs[0]!.text();

const startEncoder = (w: number, h: number) =>
  Bun.spawn(
    [
      'ffmpeg', '-v', 'error', '-y',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-video_size', `${w}x${h}`, '-framerate', String(fps), '-i', 'pipe:0',
      '-filter_complex', '[0:v]split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
      '-loop', '0', out,
    ],
    { stdin: 'pipe', stdout: 'ignore', stderr: 'pipe' },
  );
let encoder: ReturnType<typeof startEncoder> | undefined;

/** A file under `folder`, and never one above it. */
const fileIn = (folder: string, path: string) => {
  const root = join(ROOT, folder);
  const file = normalize(join(root, decodeURIComponent(path)));
  return file.startsWith(root + sep) && existsSync(file) ? new Response(Bun.file(file)) : new Response('Not found', { status: 404 });
};

/** As the show server finds one: this checkout's, its cache, the bucket, then the placeholder. */
const headshot = async (path: string) => {
  for (const folder of ['data/headshots', 'data/cache/headshots']) {
    const local = fileIn(folder, path);
    if (local.ok) return local;
  }
  const shared = await fetch(`${HEADSHOT_ORIGIN}/${path}`).catch(() => null);
  return shared?.ok ? new Response(await shared.arrayBuffer()) : fileIn('assets', 'images/headshots/placeholder.png');
};

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  maxRequestBodySize: 64 * 1024 * 1024,
  async fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === '/') return new Response(Bun.file(join(APP, 'gif.html')));
    if (pathname === '/gif.js') return new Response(script, { headers: { 'content-type': 'text/javascript' } });
    if (pathname === '/job.json') return Response.json(job);
    if (pathname.startsWith('/riv/')) return fileIn('build/riv', pathname.slice('/riv/'.length));
    if (pathname.startsWith('/assets/')) return fileIn('assets', pathname.slice('/assets/'.length));
    if (pathname.startsWith('/headshots/')) return headshot(pathname.slice('/headshots/'.length));
    if (pathname === '/remote') {
      const response = await fetch(url.searchParams.get('url')!);
      return new Response(await response.arrayBuffer(), { status: response.status });
    }
    if (pathname === '/start') {
      encoder = startEncoder(Number(url.searchParams.get('width')), Number(url.searchParams.get('height')));
      return new Response();
    }
    if (pathname === '/frame' && encoder) {
      encoder.stdin.write(await request.arrayBuffer());
      await encoder.stdin.flush();
      return new Response();
    }
    return new Response('Not found', { status: 404 });
  },
});

type Made = { ok: true; width: number; height: number; frames: number } | { ok: false; error: string };
const browser = await chromium.launch();
let made: Made;
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => console.error(`page error: ${error.message}`));
  const said = new Set<string>();
  page.on('console', (message) => {
    // Both takes say the same, on one line each; the browser repeats what the renderer reports.
    const [text = ''] = message.text().split('\n');
    if (message.type() !== 'error' || text.startsWith('Failed to load resource') || said.has(text)) return;
    said.add(text);
    console.error(`page: ${text}`);
  });
  await page.goto(server.url.href);
  made = (await page.evaluate('window.dtvGif')) as Made;
} finally {
  await browser.close();
}
await encoder?.stdin.end();
const encoded = await encoder?.exited;
void server.stop(true);
if (!made.ok) fail(made.error);
if (encoded !== 0) fail(`ffmpeg failed: ${encoder ? await new Response(encoder.stderr).text() : 'it never started'}`);

const megabytes = (Bun.file(out).size / 1e6).toFixed(1);
console.log(`${relative(process.cwd(), out)}  ${made.width} x ${made.height}, ${(made.frames / fps).toFixed(1)} s, ${megabytes} MB, made in ${((performance.now() - started) / 1000).toFixed(1)} s`);
