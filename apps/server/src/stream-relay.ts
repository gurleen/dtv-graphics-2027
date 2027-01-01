/**
 * `/streams/...`: HLS streams relayed from this server's own origin, so a renderer can play one whose host allows no
 * other site's pages. A playlist is rewritten so that every URL in it comes back here.
 *
 *   /streams/<name>/<version>/index.m3u8   a stream by name; `find` says where it is
 *   /streams/x/<signature>/<url>           a playlist, segment or key a relayed playlist named
 *
 * The signature is what keeps this from relaying anything a page on the network asks for.
 *
 * A link may be good for a few minutes only, while the stream it opened plays for hours from addresses of its own. So
 * what a link opened is kept, and a player that starts after the link ran out is given that.
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const ROUTE = '/streams';
/** How long the stream's host may take over one request. A segment is a few seconds of video. */
const TIMEOUT_MS = 30_000;
/** How long a link may take when what it opened before can answer instead. */
const AGAIN_MS = 4000;
/** Some hosts refuse a client that is not a browser. */
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const PASSED_BACK = ['content-type', 'content-range', 'accept-ranges', 'last-modified', 'etag'] as const;

const isHttp = (url: URL | null): url is URL => url !== null && /^https?:$/.test(url.protocol);

/** Where a stream plays from here. It changes with `url`, so a player never goes on with a link that was replaced. */
export const streamPath = (name: string, url: string): string => `${ROUTE}/${name}/${createHash('sha256').update(url).digest('hex').slice(0, 10)}/index.m3u8`;

/** Every URL in a playlist, its lines and its tags' `URI="..."`, through `relay`. `base` is where the playlist came from. */
export function rewritePlaylist(text: string, base: string, relay: (url: string) => string): string {
  const through = (uri: string) => {
    const url = URL.parse(uri, base);
    return isHttp(url) ? relay(url.href) : uri;
  };
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith('#')) return line.replace(/\bURI="([^"]+)"/g, (_, uri: string) => `URI="${through(uri)}"`);
      return line.trim() ? through(line.trim()) : line;
    })
    .join('\n');
}

/** A playlist and where it came from, after any redirect. */
export interface Playlist {
  readonly url: string;
  readonly text: string;
}
/** What a link opened: its list of qualities, or, for a link that redirects to a lone playlist, just where that is. */
export interface Opened {
  readonly url: string;
  readonly text: string | null;
}
export type Answer = { readonly playlist: Playlist } | { readonly playlist: null; readonly response: Response };

export const isMaster = (text: string): boolean => text.includes('#EXT-X-STREAM-INF');

export interface StreamRelayOptions {
  /** Signs the URLs in a playlist. The same one after a restart keeps a player on air going. */
  readonly key: string;
  /** The stream's own URL by name, or null for a name with none. */
  readonly find: (name: string) => string | null;
  /** What the stream's link opened last, and where to keep that. */
  readonly opened: (name: string) => Opened | null;
  readonly keep: (name: string, link: string, opened: Opened) => void;
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

export interface StreamRelay {
  respond(request: Request): Promise<Response>;
  /** A stream's first playlist: from its link, or what the link opened before if it no longer answers with one. */
  open(name: string, signal: AbortSignal): Promise<Answer | null>;
  ask(url: string, signal: AbortSignal): Promise<Answer>;
}

export function streamRelay(options: StreamRelayOptions): StreamRelay {
  const get = options.fetch ?? fetch;
  const sign = (url: string) => createHmac('sha256', options.key).update(url).digest('base64url').slice(0, 22);
  const relayed = (url: string) => `${ROUTE}/x/${sign(url)}/${Buffer.from(url).toString('base64url')}`;

  const ask = async (url: string, signal: AbortSignal, { range = null, within = TIMEOUT_MS }: { readonly range?: string | null; readonly within?: number } = {}): Promise<Answer> => {
    const refused = (text: string) => ({ playlist: null, response: new Response(text, { status: 502 }) });
    let upstream: Response;
    try {
      upstream = await get(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*', ...(range ? { range } : {}) },
        signal: AbortSignal.any([signal, AbortSignal.timeout(within)]),
      });
    } catch {
      return refused('The stream’s host did not answer');
    }
    const type = upstream.headers.get('content-type') ?? '';
    const base = upstream.url || url;
    if (upstream.ok && (/mpegurl|^text\//i.test(type) || /\.m3u8?$/i.test(new URL(base).pathname))) {
      const text = await upstream.text().catch(() => null);
      if (text === null) return refused('The stream’s host stopped answering');
      if (text.trimStart().startsWith('#EXTM3U')) return { playlist: { url: base, text } };
      // A web page's address, say, pasted for a stream's. A caption segment is text too, and passes.
      return { playlist: null, response: new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }) };
    }
    const headers = new Headers({ 'cache-control': 'no-store' });
    for (const name of PASSED_BACK) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return { playlist: null, response: new Response(upstream.body, { status: upstream.status, headers }) };
  };

  const open = async (name: string, signal: AbortSignal): Promise<Answer | null> => {
    const link = options.find(name);
    if (link === null) return null;
    const before = options.opened(name);
    // The link led to a lone playlist elsewhere, which players ask for again and again. It is asked there, not by the link.
    if (before?.text === null) {
      const again = await ask(before.url, signal, { within: AGAIN_MS });
      if (again.playlist) return again;
    }
    // The link goes first, because the addresses it gives now last longer than the ones it gave before.
    const fresh = await ask(link, signal, before ? { within: AGAIN_MS } : {});
    if (fresh.playlist) {
      const { url, text } = fresh.playlist;
      if (isMaster(text)) options.keep(name, link, { url, text });
      else if (url !== link) options.keep(name, link, { url, text: null });
      return fresh;
    }
    if (!before?.text) return fresh;
    void fresh.response.body?.cancel();
    return { playlist: { url: before.url, text: before.text } };
  };

  /** The answer to a path, or null for one this server never handed out. */
  const answer = (path: string, request: Request): Promise<Answer | null> | null => {
    const [first, second, third] = path.slice(ROUTE.length + 1).split('/');
    if (!first || !second || !third) return null;
    if (first !== 'x') {
      const link = options.find(first);
      return link !== null && path === streamPath(first, link) ? open(first, request.signal) : null;
    }
    const url = Buffer.from(third, 'base64url').toString();
    const [given, real] = [Buffer.from(second), Buffer.from(sign(url))];
    return given.length === real.length && timingSafeEqual(given, real) ? ask(url, request.signal, { range: request.headers.get('range') }) : null;
  };

  return {
    open,
    ask,
    async respond(request) {
      const found = await answer(new URL(request.url).pathname, request);
      if (!found) return new Response('Not found', { status: 404 });
      if (!found.playlist) return found.response;
      const { url, text } = found.playlist;
      return new Response(rewritePlaylist(text, url, relayed), { headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' } });
    },
  };
}
