/**
 * Draws output frames. One module serves the /renderer page, the controller's preview and
 * program monitors, and the site. It holds no data and runs no binds: each layer runs the
 * state machine in layer.ts, and this file runs its effects against the Rive runtime.
 *
 *   const renderer = createRenderer({ host, registry: GRAPHICS, rivUrl: (scene) => `/riv/${scene.file.replace(/\.rml$/, '.riv')}`, blankImage });
 *   renderer.render(frame); // as often as frames arrive; a repeated frame changes nothing
 *
 * Several renderers can share a page at different sizes. The host's box sets the scale;
 * only the RiveFile and decoded-image caches are shared.
 */

import { type AnyGraphic, flatten, LAYERS, type LayerFrame, type LayerId, type OutputFrame, type Registry, type SceneFacts } from '@dtv/playout';
import { type Effect, EMPTY, INTRO, type LayerEvent, type LayerRules, type LayerState, transition } from './layer';
import { loadInstance, type SceneInstance } from './instance';
import { motionMedia, type Overlay } from './overlays/motion-media';
import { createStreamPool } from './overlays/streams';
import { videoWall, type Wall } from './overlays/video-wall';

export type { LayerState } from './layer';
export { createStream, type Stream, type StreamState } from './overlays/streams';

export interface RendererOptions {
  /** Laid out before the first render, 16:9: every layer fills it. */
  readonly host: HTMLElement;
  readonly registry: Registry;
  /** Where the signed .riv for a scene is served. */
  readonly rivUrl: (scene: SceneFacts) => string;
  /** Bound in place of an image that fails to load, so a scene's embedded test image never shows. */
  readonly blankImage: string;
  /** Hold each intro until every other layer's outro has finished, for a preview that shows one cue at a time. */
  readonly sequential?: boolean;
  /**
   * `always`: every stream the frame names plays from the first frame on, hidden or off air, so a game is live the moment
   * it is shown. `aired`: they start when the graphic that holds them airs, hidden games too, and stop when it leaves.
   * `shown`, for a monitor: a stream plays, at its lowest quality, only while its box shows it.
   */
  readonly streams?: 'always' | 'aired' | 'shown';
  /** A layer's problem, such as a failed load, for a status line. */
  readonly onProblem?: (layer: LayerId, message: string) => void;
}

export interface Renderer {
  /** Converge on this frame. A layer missing from it goes off air. */
  render(frame: OutputFrame): void;
  /** Each layer's phase and slot, for tests and a status line. */
  layers(): Readonly<Record<LayerId, LayerState>>;
  dispose(): void;
}

interface LayerRun {
  readonly element: HTMLElement;
  state: LayerState;
  instance: SceneInstance | null;
  overlay: Overlay | null;
  wall: Wall | null;
}

const without = <T>(values: Readonly<Record<string, T>>, names: ReadonlySet<string>) => Object.fromEntries(Object.entries(values).filter(([name]) => !names.has(name)));

const NO_RULES: LayerRules = { frozenOnAir: new Set(), stepKeys: new Set(), transition: null };

function rulesFor(entry: AnyGraphic | undefined): LayerRules {
  if (!entry) return NO_RULES;
  const stepKeys = new Set<string>();
  for (let step = 0; step < (entry.steps?.count ?? 0); step++) {
    for (const name of Object.keys(flatten(entry.steps!.values(step), entry.scene))) stepKeys.add(name);
  }
  return { frozenOnAir: new Set(entry.frozenOnAir ?? []), stepKeys, transition: entry.steps?.transition ?? null };
}

export function createRenderer(options: RendererOptions): Renderer {
  const { host, registry } = options;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';

  const rules = new Map<string, LayerRules>();
  const rulesOf = (frame: LayerFrame) => {
    let found = rules.get(frame.graphic);
    if (!found) rules.set(frame.graphic, (found = rulesFor(registry[frame.graphic])));
    return found;
  };

  // Bottom to top, in LAYERS order.
  const runs = new Map<LayerId, LayerRun>(
    LAYERS.map((layer) => {
      const element = document.createElement('div');
      element.dataset.layer = layer;
      element.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      host.append(element);
      return [layer, { element, state: EMPTY, instance: null, overlay: null, wall: null }];
    }),
  );
  const onAir = options.streams === 'always' || options.streams === 'aired';
  const streams = createStreamPool(host, onAir ? 'fit' : 'lowest');
  let disposed = false;
  /** Layers loaded and entering whose intro waits on another layer's outro. */
  const held = new Set<LayerId>();
  const leaving = () => [...runs.values()].some((run) => run.state.phase === 'leaving');
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const after = (ms: number, then: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      then();
    }, ms);
    timers.add(timer);
  };

  const dispatch = (layer: LayerId, event: LayerEvent) => {
    if (disposed) return;
    const run = runs.get(layer)!;
    const { state, effects } = transition(run.state, event, rulesOf);
    run.state = state;
    for (const effect of effects) perform(layer, run, effect);
    if (!held.size || leaving()) return;
    for (const waiting of held) play(waiting, runs.get(waiting)!);
    held.clear();
  };

  const problem = (layer: LayerId, message: string) => {
    console.error(`renderer: ${layer}: ${message}`);
    options.onProblem?.(layer, message);
  };

  /** The frame whose instance the layer holds: every state but empty has one. */
  const frameOf = (run: LayerRun) => (run.state.phase === 'empty' ? null : run.state.frame);

  function perform(layer: LayerId, run: LayerRun, effect: Effect): void {
    const frame = frameOf(run);
    const entry = frame ? registry[frame.graphic] : undefined;
    switch (effect.type) {
      case 'load':
        return void load(layer, run, effect.frame);
      case 'write':
        void run.instance?.write(run.wall ? without(effect.values, run.wall.owns) : effect.values);
        return;
      case 'media':
        void run.overlay?.setMedia(effect.url);
        return;
      case 'videos':
        run.wall?.setTiles(effect.tiles);
        return;
      case 'play':
        if (options.sequential && leaving()) return void held.add(layer);
        return play(layer, run);
      case 'animate': {
        const slot = frame!.slot;
        return after(entry?.scene.animations[effect.animation] ?? 0, () => dispatch(layer, { type: 'animated', slot }));
      }
      case 'stop': {
        run.instance?.setPlaying(false);
        run.overlay?.setPlaying(false);
        run.wall?.stop();
        const slot = frame!.slot;
        const outro = entry?.scene.animations.Outro ?? 0;
        if (!run.instance) return after(outro, () => dispatch(layer, { type: 'exited', slot }));
        const signal = entry?.exitSignal;
        const started = performance.now();
        void run.instance.exited(signal, outro).then((by) => {
          const said = `${frame!.graphic} let go ${Math.round(performance.now() - started)} ms after the outro began (Outro ${outro} ms)`;
          if (signal && by === 'timer') problem(layer, `${said}: ${signal} never read 0`);
          else console.debug(`renderer: ${layer}: ${said}, on ${by === 'signal' ? `${signal} reading 0` : 'its length'}`);
          dispatch(layer, { type: 'exited', slot });
        });
        return;
      }
      case 'dispose':
        run.overlay?.dispose();
        run.wall?.dispose();
        run.instance?.dispose();
        run.overlay = null;
        run.wall = null;
        run.instance = null;
        return;
    }
  }

  function play(layer: LayerId, run: LayerRun): void {
    const frame = frameOf(run)!;
    run.instance?.setPlaying(true);
    run.overlay?.setPlaying(true);
    run.wall?.play();
    after(registry[frame.graphic]?.scene.animations[INTRO] ?? 0, () => dispatch(layer, { type: 'animated', slot: frame.slot }));
  }

  async function load(layer: LayerId, run: LayerRun, frame: LayerFrame): Promise<void> {
    const entry = registry[frame.graphic];
    try {
      if (!entry) throw new Error(`No graphic ${frame.graphic} in the registry`);
      const instance = await loadInstance({
        parent: run.element,
        url: options.rivUrl(entry.scene),
        scene: entry.scene,
        values: frame.values,
        blankImage: options.blankImage,
      });
      if (disposed) return instance.dispose();
      run.instance = instance;
      const spec = entry.overlay;
      if (spec) {
        run.overlay = motionMedia(spec, instance.stage, (opacity) => instance.setNumber(spec.stillOpacity, opacity));
        await run.overlay.setMedia(frame.media);
      }
      if (entry.videos) {
        run.wall = videoWall(entry.videos, streams, instance.setNumber, { playHidden: onAir });
        run.wall.setTiles(frame.videos);
      }
      dispatch(layer, { type: 'loaded', slot: frame.slot });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      problem(layer, `${frame.graphic} (${frame.slot}) did not load: ${message}`);
      dispatch(layer, { type: 'loadFailed', slot: frame.slot, error: message });
    }
  }

  return {
    render(frame) {
      if (options.streams === 'always') streams.keep(frame.streams);
      for (const layer of LAYERS) dispatch(layer, { type: 'frame', frame: frame.layers.find((each) => each.layer === layer) ?? null });
    },
    layers: () => Object.fromEntries([...runs].map(([layer, run]) => [layer, run.state])) as Record<LayerId, LayerState>,
    dispose() {
      disposed = true;
      for (const timer of timers) clearTimeout(timer);
      for (const run of runs.values()) {
        run.overlay?.dispose();
        run.wall?.dispose();
        run.instance?.dispose();
        run.element.remove();
      }
      streams.dispose();
    },
  };
}
