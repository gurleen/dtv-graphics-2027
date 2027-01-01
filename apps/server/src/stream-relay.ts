/**
 * `/streams/...`: HLS streams relayed from this server's own origin, so a renderer can play one whose host allows no
 * other site's pages. A playlist is rewritten so that every URL in it comes back here.
 *
 *   /streams/<name>/<version>/index.m3u8   a stream by name; `find` says where it is
 *   /streams/x/<signature>/<url>           a playlist, segment or key a relayed playlist named
 *
 * The signature is what keeps this from relaying anything a page on the network asks for.
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const ROUTE = '/streams';
/** How long the stream's host may take over one request. A segment is a few seconds of video. */
const TIMEOUT_MS = 30_000;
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

export interface StreamRelayOptions {
  /** Signs the URLs in a playlist. The same one after a restart keeps a player on air going. */
  readonly key: string;
  /** The stream's own URL by name, or null for a name with none. */
  readonly find: (name: string) => string | null;
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

export function streamRelay(options: StreamRelayOptions) {
  const get = options.fetch ?? fetch;
  const sign = (url: string) => createHmac('sha256', options.key).update(url).digest('base64url').slice(0, 22);
  const relayed = (url: string) => `${ROUTE}/x/${sign(url)}/${Buffer.from(url).toString('base64url')}`;

  /** The URL a request asks for, or null for one this server never handed out. */
  const wanted = (path: string): string | null => {
    const [first, second, third] = path.slice(ROUTE.length + 1).split('/');
    if (!first || !second || !third) return null;
    if (first !== 'x') {
      const url = options.find(first);
      return url !== null && path === streamPath(first, url) ? url : null;
    }
    const url = Buffer.from(third, 'base64url').toString();
    const [given, real] = [Buffer.from(second), Buffer.from(sign(url))];
    return given.length === real.length && timingSafeEqual(given, real) ? url : null;
  };

  return async (request: Request): Promise<Response> => {
    const url = wanted(new URL(request.url).pathname);
    if (url === null) return new Response('Not found', { status: 404 });
    const range = request.headers.get('range');
    let upstream: Response;
    try {
      upstream = await get(url, {
        headers: { 'user-agent': USER_AGENT, accept: '*/*', ...(range ? { range } : {}) },
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
    } catch {
      return new Response('The stream’s host did not answer', { status: 502 });
    }
    const type = upstream.headers.get('content-type') ?? '';
    const base = upstream.url || url;
    if (upstream.ok && (/mpegurl|^text\//i.test(type) || /\.m3u8?$/i.test(new URL(base).pathname))) {
      const text = await upstream.text().catch(() => null);
      if (text === null) return new Response('The stream’s host stopped answering', { status: 502 });
      // A web page's address, say, pasted for a stream's. A caption segment is text too, and passes.
      if (text.trimStart().startsWith('#EXTM3U')) {
        return new Response(rewritePlaylist(text, base, relayed), { headers: { 'content-type': 'application/vnd.apple.mpegurl', 'cache-control': 'no-store' } });
      }
      return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    }
    const headers = new Headers({ 'cache-control': 'no-store' });
    for (const name of PASSED_BACK) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  };
}
