/**
 * The installed app: the show server in one executable that Velopack installs and updates. `scripts/build.ts` builds it.
 * It also runs as each feed tool, when the server starts it as one.
 */

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { feedCommand, feedFromArgv } from './feeds';

const feed = feedFromArgv(process.argv);
if (feed) await feed();
else await runApp();

async function runApp() {
  const { VelopackApp } = await import('velopack');
  // First, because the installer and updater run this executable with hook arguments and Velopack then ends the process.
  VelopackApp.build().setAutoApplyOnStartup(false).run();

  const { APP, DATA, FILES, loadSettings } = await import('./paths');
  mkdirSync(DATA, { recursive: true });
  const log = (line: string) => appendFileSync(join(DATA, 'app.log'), `${new Date().toISOString()} ${APP.version} ${line}\n`);
  loadSettings();
  try {
    const port = Number(process.env.PORT ?? 8975);
    const { serve } = await import('@dtv/server');
    const db = process.env.DTV_DB ?? join(DATA, 'dtv.sqlite');
    const server = await serve({
      port,
      db: { path: db, backups: join(DATA, 'backups') },
      assets: join(FILES, 'assets'),
      riv: join(FILES, 'riv'),
      headshotCache: join(DATA, 'headshots'),
      feedCommand,
    });
    log(`serving on ${server.port}`);
    const quit = async () => {
      await server.stop();
      log('stopped');
      process.exit(0);
    };
    process.on('SIGINT', quit);
    process.on('SIGTERM', quit);
    const { serveTrial } = await import('./trial');
    serveTrial(port + 1, process.env.DTV_UPDATE_URL ?? '', quit);
  } catch (error) {
    log(`failed to start: ${error instanceof Error ? error.stack : String(error)}`);
    process.exit(1);
  }
}
