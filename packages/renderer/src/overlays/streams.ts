/**
 * Live HLS streams as <video> elements that never stop. Each URL has one player. It sits in the page from the moment
 * it is asked for until it is let go, and a stream nobody is showing plays on, unseen, so it is live the moment it is
 * shown. Moving a <video> in the document pauses it, so a player is placed by its style and never re-parented.
 *
 * Every player is silent: muted, at no volume, and muted again if anything changes that.
 */

import type { Url } from '@dtv/domain';
import Hls from 'hls.js/dist/hls.light.min.js';
import { fresh, hasPicture, isLost, sampled } from './health';

const SAMPLE_MS = 500;
/** Between tries at a stream that fails: doubled each time, up to the last. */
const RETRY_MS = [2000, 15_000] as const;

export type StreamState = 'loading' | 'playing' | 'ended' | 'failed';

export interface Stream {
  readonly element: HTMLVideoElement;
  /** `playing` has a moving picture. A frozen stream is `loading` again until it moves. */
  state(): StreamState;
  /** Why it is not playing, as the player says it. */
  problem(): string | null;
  dispose(): void;
}

export interface StreamOptions {
  /** `fit` takes the quality the box's size needs; `lowest` is for a small monitor. */
  readonly quality: 'fit' | 'lowest';
  readonly onChange?: () => void;
}

export function createStream(url: string, { quality, onChange }: StreamOptions): Stream {
  const element = document.createElement('video');
  // No `autoplay`: a browser pauses a muted autoplay video it thinks nobody can see, and a hidden game must run on.
  element.playsInline = true;
  element.disablePictureInPicture = true;
  const silence = () => {
    if (element.muted && element.volume === 0) return;
    element.muted = true;
    element.volume = 0;
  };
  element.defaultMuted = true;
  silence();
  element.addEventListener('volumechange', silence);

  let hls: Hls | null = null;
  let health = fresh(performance.now());
  let problem: string | null = null;
  let failures = 0;
  let retryAt = 0;
  let last: StreamState = 'loading';
  let recovered = false;

  const play = () => void element.play().catch(() => {});

  const stop = () => {
    hls?.destroy();
    hls = null;
  };
  const start = () => {
    stop();
    retryAt = 0;
    recovered = false;
    health = fresh(performance.now());
    if (!Hls.isSupported()) {
      // Safari plays HLS itself.
      element.src = url;
      element.load();
      return play();
    }
    const player = new Hls({
      capLevelToPlayerSize: quality === 'fit',
      // Live boxes need little behind them or ahead, and a dozen of them share the machine's memory.
      backBufferLength: 10,
      maxBufferLength: 12,
      maxMaxBufferLength: 24,
      liveSyncDurationCount: 3,
      // A stream that stalled jumps back to the live edge rather than run late for the rest of the game.
      liveMaxLatencyDurationCount: 8,
    });
    hls = player;
    player.on(Hls.Events.MANIFEST_PARSED, () => {
      if (quality === 'lowest') player.autoLevelCapping = 0;
      play();
    });
    player.on(Hls.Events.ERROR, (_event, { fatal, type, details, response }) => {
      if (!fatal || hls !== player) return;
      problem = response?.code ? `${details} (${response.code})` : details;
      if (type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
        recovered = true;
        return player.recoverMediaError();
      }
      stop();
      retryAt = performance.now() + Math.min(RETRY_MS[0] * 2 ** failures++, RETRY_MS[1]);
    });
    player.loadSource(url);
    player.attachMedia(element);
  };

  const state = (): StreamState => {
    if (element.ended) return 'ended';
    if (hasPicture(health, performance.now())) return 'playing';
    return retryAt ? 'failed' : 'loading';
  };

  const timer = setInterval(() => {
    const now = performance.now();
    health = sampled(health, { now, time: element.currentTime, hasFrame: element.readyState >= 2 });
    if (!element.ended) {
      if (retryAt ? now >= retryAt : isLost(health, now)) {
        problem ??= 'The stream stopped';
        start();
      } else if (element.paused && element.readyState >= 2) play();
    }
    const next = state();
    if (next === 'playing') {
      problem = null;
      failures = 0;
    }
    if (next === last) return;
    last = next;
    onChange?.();
  }, SAMPLE_MS);
  start();

  return {
    element,
    state,
    problem: () => problem,
    dispose() {
      clearInterval(timer);
      stop();
      element.removeAttribute('src');
      element.load();
      element.remove();
    },
  };
}

export interface StreamPool {
  /** Play exactly these, whether or not anything shows them; a stream that is taken stays until it is let go. */
  keep(urls: readonly Url[]): void;
  /** The one player for a URL, started if need be, until `release`. One taker at a time. */
  take(url: Url): Stream;
  release(url: Url): void;
  dispose(): void;
}

/** `host` is the renderer's own; the players stand above everything it draws. */
export function createStreamPool(host: HTMLElement, quality: StreamOptions['quality']): StreamPool {
  const container = document.createElement('div');
  container.dataset.streams = '';
  container.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  host.append(container);
  const streams = new Map<Url, Stream>();
  const taken = new Set<Url>();
  let kept = new Set<Url>();

  const open = (url: Url) => {
    let stream = streams.get(url);
    if (!stream) {
      stream = createStream(url, { quality });
      park(stream.element);
      container.append(stream.element);
      streams.set(url, stream);
    }
    return stream;
  };
  const settle = () => {
    for (const [url, stream] of streams) {
      if (kept.has(url) || taken.has(url)) continue;
      stream.dispose();
      streams.delete(url);
    }
  };

  return {
    keep(urls) {
      kept = new Set(urls);
      for (const url of kept) open(url);
      settle();
    },
    take(url) {
      taken.add(url);
      return open(url);
    },
    release(url) {
      taken.delete(url);
      const stream = streams.get(url);
      if (stream) park(stream.element);
      settle();
    },
    dispose() {
      for (const stream of streams.values()) stream.dispose();
      streams.clear();
      container.remove();
    },
  };
}

/** Out of sight and still playing, at a box's usual size so the player picks a quality near what it will need. */
const park = (element: HTMLVideoElement) => {
  element.style.cssText = 'position:absolute;left:0;top:0;width:40%;height:40%;object-fit:cover;opacity:0';
};
