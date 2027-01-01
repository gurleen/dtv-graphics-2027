/**
 * Keeps each linked stream open from the moment its link is pasted, with nobody watching: opens it while the link is
 * good, then asks for its lightest playlist as often as a player would. A host that closes a stream nobody asks for
 * keeps this one, so a player can start at any time. No video is downloaded.
 */

import { isMaster, type Opened, type StreamRelay } from './stream-relay';

/** Between tries at a stream that does not answer: doubled each time, up to the last. */
const RETRY_MS = [5000, 120_000] as const;
/** A playlist says how long its segments are, and a player asks for it about that often. */
const PACE_MS = [2000, 10_000] as const;

/** The playlist of a stream's lowest quality; a lone playlist is its own. */
export function lightest({ url, text }: Opened): string | null {
  if (text === null || !isMaster(text)) return url;
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const qualities = lines.flatMap((line, index) => {
    if (!line.startsWith('#EXT-X-STREAM-INF')) return [];
    const at = lines.slice(index + 1).find((next) => next && !next.startsWith('#'));
    const address = at && URL.parse(at, url);
    return address ? [{ address: address.href, bandwidth: Number(/[:,]BANDWIDTH=(\d+)/.exec(line)?.[1] ?? Infinity) }] : [];
  });
  return qualities.sort((a, b) => a.bandwidth - b.bandwidth)[0]?.address ?? null;
}

const pace = (text: string) => Math.min(PACE_MS[1], Math.max(PACE_MS[0], Number(/#EXT-X-TARGETDURATION:(\d+)/.exec(text)?.[1] ?? 6) * 1000));

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

export interface StreamHold {
  /** Hold exactly these, each link by its stream's name. */
  follow(links: ReadonlyMap<string, string>): void;
  close(): void;
}

/** `opened` is what a stream's link opened last, which is what the next player gets. */
export function holdStreams(relay: Pick<StreamRelay, 'open' | 'ask'>, opened: (name: string) => Opened | null, wait: (ms: number, signal: AbortSignal) => Promise<void> = sleep): StreamHold {
  const held = new Map<string, { readonly link: string; readonly stop: AbortController }>();

  const hold = async (name: string, signal: AbortSignal) => {
    let failures = 0;
    while (!signal.aborted) {
      const first = await relay.open(name, signal);
      if (first && !first.playlist) void first.response.body?.cancel();
      while (first?.playlist && !signal.aborted) {
        // Read again each time: a player that opened the link since may have been given a new session, and that one is to last.
        const url = lightest(opened(name) ?? first.playlist);
        if (!url) break;
        const answer = await relay.ask(url, signal);
        if (!answer.playlist) {
          void answer.response.body?.cancel();
          break;
        }
        const { playlist } = answer;
        if (playlist.text.includes('#EXT-X-ENDLIST')) return;
        failures = 0;
        await wait(pace(playlist.text), signal);
      }
      if (!signal.aborted) await wait(Math.min(RETRY_MS[1], RETRY_MS[0] * 2 ** failures++), signal);
    }
  };

  return {
    follow(links) {
      for (const [name, { link, stop }] of held) {
        if (links.get(name) === link) continue;
        stop.abort();
        held.delete(name);
      }
      for (const [name, link] of links) {
        if (held.has(name)) continue;
        const stop = new AbortController();
        held.set(name, { link, stop });
        void hold(name, stop.signal).catch((error) => console.error(`Holding the stream of game ${name} stopped:`, error));
      }
    },
    close() {
      for (const { stop } of held.values()) stop.abort();
      held.clear();
    },
  };
}
