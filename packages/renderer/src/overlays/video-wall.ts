/**
 * A registry entry's `videos`: streams from the pool laid over the scene's boxes. A box opens from its middle once its
 * game is shown and its stream has a picture, and closes when either stops, which leaves what the scene draws there.
 * The scene's own number for the box follows, so its score bar changes over with the video.
 *
 * A box is known by what it holds, not by its number. When a game turns up in another box, the scene's two boxes trade
 * what they show and where they stand in one frame, which nobody sees, and then travel. The stream is never touched.
 *
 * The canvas is drawn once per frame, before this runs, from the numbers written the frame before. So each video is
 * styled a frame after its numbers are written, and lands with them.
 */

import type { AnyGraphic, VideoTile } from '@dtv/playout';
import { aim, CLOSED, type Opening, openness, type WallClock } from './opening';
import { type Area, headed, type Move, placeAt, still, uncovered } from './place';
import type { Stream, StreamPool } from './streams';

export type VideoWallSpec = NonNullable<AnyGraphic['videos']>;

export interface Wall {
  /** The scene's numbers this writes, which nothing else may. */
  readonly owns: ReadonlySet<string>;
  setTiles(tiles: readonly VideoTile[]): void;
  play(): void;
  stop(): void;
  dispose(): void;
}

interface Box {
  tile: VideoTile;
  stream: Stream | null;
  opening: Opening;
  move: Move;
}

const STAGE = { width: 1920, height: 1080 } as const;
const percent = (value: number, of: number) => `${(value / of) * 100}%`;
const NOWHERE = still({ x: 0, y: 0, scale: 0 });

export function videoWall(spec: VideoWallSpec, pool: StreamPool, setNumber: (name: string, value: number) => void, options: { readonly playHidden: boolean }): Wall {
  let boxes: Box[] = [];
  let clock: WallClock = { playedAt: null, stoppedAt: null };
  let frame = 0;
  /** What each number and each style last got, so a wall at rest costs nothing. */
  const numbers = new Map<string, number>();
  const styles = new WeakMap<HTMLElement, string>();
  /** The styles that go with the numbers the canvas draws next. */
  let next: (() => void)[] = [];

  const write = (name: string, value: number) => {
    if (numbers.get(name) === value) return;
    numbers.set(name, value);
    setNumber(name, value);
  };
  const wants = (tile: VideoTile) => tile.url !== null && (tile.shown || options.playHidden);
  const letGo = (box: Box) => {
    if (box.stream) pool.release(box.tile.url!);
    box.stream = null;
    box.opening = CLOSED;
  };

  const style = (element: HTMLVideoElement, area: Area, open: number, seen: readonly Area[] | null) => {
    const key = JSON.stringify([area, open, seen]);
    if (styles.get(element) === key) return;
    styles.set(element, key);
    const unit = (element.parentElement?.clientWidth ?? STAGE.width) / STAGE.width;
    const round = (value: number) => Math.round(value * unit * 100) / 100;
    const path = seen?.map((each) => {
      const [left, top, right, bottom] = [each.left - area.left, each.top - area.top, each.right - area.left, each.bottom - area.top].map(round);
      return `M${left} ${top}H${right}V${bottom}H${left}Z`;
    });
    Object.assign(element.style, {
      left: percent(area.left, STAGE.width),
      top: percent(area.top, STAGE.height),
      width: percent(area.right - area.left, STAGE.width),
      height: percent(area.bottom - area.top, STAGE.height),
      opacity: open > 0 && seen?.length !== 0 ? '1' : '0',
      clipPath: path?.length ? `path("${path.join('')}")` : open > 0 && open < 1 ? `inset(0 ${(1 - open) * 50}%)` : 'none',
    });
  };

  /** Write every number for `now`, and keep the styles that go with them. */
  const draw = (now: number) => {
    next = [];
    const fronts: Area[] = [];
    spec.place.forEach((names, index) => {
      const box = boxes[index];
      const { x, y, scale } = placeAt(box?.move ?? NOWHERE, now);
      const open = box ? openness(box.opening, now) : 0;
      write(names.x, x);
      write(names.y, y);
      write(names.scale, scale);
      write(spec.showing[index]!, open);
      const right = x + spec.box.width * scale;
      if (box?.stream) {
        const { element } = box.stream;
        const area = { left: x, top: y, right, bottom: y + spec.box.video * scale };
        const shut = ((1 - open) * (right - x)) / 2;
        // The scene draws the boxes before this one over it, and a video stands over the whole scene.
        const seen = open > 0 ? uncovered({ ...area, left: x + shut, right: right - shut }, fronts) : null;
        next.push(() => style(element, area, open, seen));
      }
      if (scale > 0) fronts.push({ left: x, top: y, right, bottom: y + spec.box.height * scale });
    });
  };

  const tick = () => {
    for (const apply of next) apply();
    const now = performance.now();
    boxes.forEach((box, index) => {
      const open = box.tile.shown && box.stream?.state() === 'playing';
      box.opening = aim(box.opening, { index, open, now, clock, timing: spec });
      // A monitor has no use for a stream once its box has closed.
      if (box.stream && !wants(box.tile) && openness(box.opening, now) === 0) letGo(box);
    });
    draw(now);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    owns: new Set(spec.place.flatMap(({ x, y, scale }) => [x, y, scale])),
    setTiles(tiles) {
      const now = performance.now();
      const before = new Map(boxes.map((box) => [box.tile.key, box]));
      boxes = tiles.map((tile) => {
        const box = before.get(tile.key);
        before.delete(tile.key);
        if (!box) return { tile, stream: null, opening: CLOSED, move: still(tile) };
        if (box.tile.url !== tile.url) letGo(box);
        box.tile = tile;
        // Until the graphic plays nobody sees a box, so it goes straight to its place.
        box.move = clock.playedAt === null ? still(tile) : headed(box.move, tile, now);
        return box;
      });
      before.forEach(letGo);
      for (const box of boxes) if (!box.stream && wants(box.tile)) box.stream = pool.take(box.tile.url!);
      // What the boxes show has just been written, so where they stand goes with it, before the canvas is drawn again.
      draw(now);
    },
    play() {
      clock = { playedAt: performance.now(), stoppedAt: null };
    },
    stop() {
      clock = { ...clock, stoppedAt: performance.now() };
    },
    dispose() {
      cancelAnimationFrame(frame);
      boxes.forEach(letGo);
    },
  };
}
