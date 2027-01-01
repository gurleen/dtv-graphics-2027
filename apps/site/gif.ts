/**
 * The page `scripts/gif.ts` drives: it plays one graphic's intro, steps and outro on a clock it
 * steps itself, so a take is captured as fast as it draws and every run gives the same frames.
 *
 * It plays the take twice: once to find the box the graphic draws in, and once to post that box of
 * every frame. gif.html replaces the page's clock before this module loads.
 */

import { DEMO_OUT_OF_TOWN, GRAPHICS } from '@dtv/graphics';
import { createLocalShow, entryOf, type OutputFrame } from '@dtv/playout';
import { createRenderer } from '@dtv/renderer';
import type { GifJob } from './gif_job';
import { siteSportOf } from './world';

declare global {
  interface Window {
    /** Moves the page's clock on by `ms`, running the timers and animation frames that come due. */
    dtvTick(ms: number): void;
    /** Hands the tool the result. */
    dtvGifDone(made: object): void;
  }
}

const [WIDTH, HEIGHT] = [1920, 1080];
/** The bounds are read at a quarter size. */
const PROBE = 4;
/** Clear space kept around the graphic, in canvas units. */
const MARGIN = 28;
const LOAD_TIMEOUT_MS = 20_000;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const job = (await (await fetch('/job.json')).json()) as GifJob;
const entry = entryOf(GRAPHICS, job.graphic)!;
const stage = document.getElementById('stage') as HTMLDivElement;

/** Lets promises, image decodes and posted messages run. The page's own setTimeout is the stepped one. */
const settle = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

const surface = (width: number, height: number, willReadFrequently: boolean) => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d', { willReadFrequently })!;
  context.imageSmoothingQuality = 'high';
  return context;
};
const canvases = () => [...stage.querySelectorAll('canvas')];

/** Another host's image goes through the tool's server, which needs no CORS header. */
const sameOrigin = (frame: OutputFrame): OutputFrame => ({
  ...frame,
  layers: frame.layers.map((layer) => ({
    ...layer,
    values: Object.fromEntries(Object.entries(layer.values).map(([name, value]) => [name, typeof value === 'string' && value.startsWith('https://') ? `/remote?url=${encodeURIComponent(value)}` : value])),
  })),
});

/** One whole take, calling `capture` for every frame of the result. */
async function play(capture: () => Promise<void> | void): Promise<void> {
  const problems: string[] = [];
  const show = createLocalShow({ registry: GRAPHICS, snapshot: job.world.snapshot, ...job.world.games[siteSportOf(entry)], outOfTown: DEMO_OUT_OF_TOWN, now: job.world.now });
  const renderer = createRenderer({
    host: stage,
    registry: GRAPHICS,
    rivUrl: (scene) => `/riv/${scene.file.replace(/\.rml$/, '.riv')}`,
    blankImage: '/assets/images/blank.png',
    onProblem: (_layer, message) => problems.push(message),
  });
  const stop = show.subscribe(() => renderer.render(sameOrigin(show.frame())));

  // Rive steps in frames near 60 a second, whatever the GIF keeps.
  const substeps = Math.ceil(60 / job.fps);
  const tick = async () => {
    window.dtvTick(1000 / job.fps / substeps);
    await settle();
    if (problems.length) throw new Error(problems.join('; '));
  };
  const frame = async () => {
    for (let n = 0; n < substeps; n++) await tick();
    await capture();
  };
  const layerOf = (graphic: string) => show.frame().layers.find((layer) => layer.graphic === graphic);
  const phase = () => renderer.layers()[entry.layer].phase;
  const air = (graphic: string) => {
    const cue = show.show().rundown.find((each) => each.graphic === graphic)!;
    show.command({ type: 'air', operator: show.operator, ref: { kind: 'rundown', cue: cue.id } });
    const layer = layerOf(graphic);
    if (!layer || layer.error) throw new Error(`${graphic} does not bind: ${layer?.error ?? 'it did not go to air'}`);
    return layer;
  };
  /** Ready is read at every tick, not every frame, so a take starts on its first tick however long the load took. */
  const until = async (what: string, ready: () => boolean) => {
    // The clock the ticks move is not the one a download takes.
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    while (!ready()) {
      if (Date.now() > deadline) throw new Error(`${what} took more than ${LOAD_TIMEOUT_MS / 1000} s`);
      await tick();
    }
  };
  const hold = async (seconds: number) => {
    for (let n = Math.round(seconds * job.fps); n > 0; n--) await frame();
  };

  try {
    if (job.beside) {
      const beside = air(job.beside);
      await until(`${job.beside} loading`, () => renderer.layers()[beside.layer].phase === 'on');
    }
    const { layer, slot } = air(entry.id);
    await until(`${entry.id} loading`, () => phase() !== 'loading');
    while (phase() === 'entering') await frame();
    await hold(job.hold);
    for (let to = 1; to < (entry.steps?.count ?? 1); to++) {
      show.command({ type: 'step', layer, slot, to });
      while (phase() === 'entering') await frame();
      await hold(job.hold);
    }
    show.command({ type: 'clear', layer, slot });
    while (phase() !== 'empty') await frame();
    await hold(job.tail);
  } finally {
    stop();
    renderer.dispose();
  }
}

async function bounds(): Promise<{ box: Box; frames: number }> {
  const probe = surface(WIDTH / PROBE, HEIGHT / PROBE, true);
  const { width, height } = probe.canvas;
  let [left, top, right, bottom, frames] = [width, height, -1, -1, 0];
  await play(() => {
    frames++;
    probe.clearRect(0, 0, width, height);
    for (const canvas of canvases()) probe.drawImage(canvas, 0, 0, width, height);
    const { data } = probe.getImageData(0, 0, width, height);
    for (let y = 0, at = 3; y < height; y++) {
      for (let x = 0; x < width; x++, at += 4) {
        if (data[at]! < 8) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  });
  if (right < 0) throw new Error(`${entry.id} drew nothing`);
  if (job.full) return { box: { x: 0, y: 0, width: WIDTH, height: HEIGHT }, frames };
  const x = Math.max(0, left * PROBE - MARGIN);
  const y = Math.max(0, top * PROBE - MARGIN);
  return { box: { x, y, width: Math.min(WIDTH, (right + 1) * PROBE + MARGIN) - x, height: Math.min(HEIGHT, (bottom + 1) * PROBE + MARGIN) - y }, frames };
}

const post = async (path: string, body?: BodyInit) => {
  const response = await fetch(path, { method: 'POST', ...(body === undefined ? {} : { body }) });
  if (!response.ok) throw new Error(`${path}: ${await response.text()}`);
};

async function run() {
  const { box, frames } = await bounds();
  const scale = Math.min(1, job.width / box.width);
  const [width, height] = [Math.round(box.width * scale), Math.round(box.height * scale)];
  const out = surface(width, height, true);
  await post(`/start?width=${width}&height=${height}`);
  let posted = 0;
  await play(async () => {
    out.fillStyle = job.background;
    out.fillRect(0, 0, width, height);
    // A layer's canvas is the page's size, which is the graphic's.
    for (const canvas of canvases()) out.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, width, height);
    await post('/frame', out.getImageData(0, 0, width, height).data);
    posted++;
  });
  if (posted !== frames) throw new Error(`The two takes differ: ${frames} frames, then ${posted}`);
  return { width, height, frames };
}

window.dtvGifDone(await run().then((made) => ({ ok: true, ...made }), (error: unknown) => ({ ok: false, error: error instanceof Error ? error.message : String(error) })));
