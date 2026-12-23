/** Update controls over plain HTTP on the port after the server's, for the first Windows trial. The Tools page replaces them. */

import { type UpdateInfo, UpdateManager } from 'velopack';

export function serveTrial(port: number, feed: string, quit: () => Promise<void>) {
  let found: UpdateInfo | null = null;
  Bun.serve({
    port,
    hostname: '127.0.0.1',
    idleTimeout: 120,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      try {
        const updates = new UpdateManager(feed, { AllowVersionDowngrade: searchParams.has('downgrade'), MaximumDeltasBeforeFallback: 10 });
        if (pathname === '/version') return Response.json(updates.getCurrentVersion());
        if (pathname === '/check') return Response.json((found = await updates.checkForUpdatesAsync()));
        if (!found) return Response.json({ error: 'nothing found' });
        if (pathname === '/download') return Response.json((await updates.downloadUpdateAsync(found)) ?? 'ok');
        if (pathname === '/apply') {
          updates.waitExitThenApplyUpdate(found, true, true);
          setTimeout(quit, 100);
          return Response.json('ok');
        }
        return new Response('Not found', { status: 404 });
      } catch (error) {
        return Response.json({ error: String(error) });
      }
    },
  });
}
