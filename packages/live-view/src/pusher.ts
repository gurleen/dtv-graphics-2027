/** When to push: on a change, at most one every 500 ms and one at a time, and a heartbeat when nothing changes. */

/** How long after the last push began the next one may begin, by why there is a next one. */
const WAIT_MS = {
  changed: 500,
  /** The page warns after 45 s without a push. */
  idle: 12_000,
  failed: 2_000,
} as const;

export interface Timers {
  readonly now: () => number;
  readonly set: (run: () => void, delayMs: number) => unknown;
  readonly clear: (timer: unknown) => void;
}

/** Monotonic, so a correction of the PC's wall clock cannot hold a push back. */
const SYSTEM: Timers = { now: () => performance.now(), set: setTimeout, clear: (timer) => clearTimeout(timer as Timer) };

export interface Pusher {
  /** There is something new to push. Sends nothing until it is first called. */
  changed(): void;
  /** Cuts off the push in flight and sends no more. */
  stop(): void;
}

/** `push` sends the state as it is when called and answers whether it landed; one that did not is tried again. */
export function createPusher(push: (signal: AbortSignal) => Promise<boolean>, timers: Timers = SYSTEM): Pusher {
  const stopped = new AbortController();
  let next: keyof typeof WAIT_MS = 'idle';
  let lastBegan = -Infinity;
  let inFlight = false;
  let timer: unknown;

  function schedule() {
    if (inFlight || stopped.signal.aborted) return;
    timers.clear(timer);
    timer = timers.set(() => void begin(), Math.max(0, lastBegan + WAIT_MS[next] - timers.now()));
  }

  async function begin() {
    inFlight = true;
    lastBegan = timers.now();
    next = 'idle';
    const landed = await push(stopped.signal);
    inFlight = false;
    if (!landed) next = 'failed';
    schedule();
  }

  return {
    changed() {
      // A failed push already sends the latest state when its wait is over.
      if (next === 'idle') next = 'changed';
      schedule();
    },
    stop() {
      stopped.abort();
      timers.clear(timer);
    },
  };
}
