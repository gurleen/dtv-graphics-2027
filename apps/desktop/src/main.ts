/**
 * The installed app: the show server in one executable that Velopack installs and updates. `scripts/build.ts` builds it.
 * It also runs as each feed tool, when the server starts it as one.
 */

import { feedFromArgv } from './feeds';

/** Marks the process that runs the app on macOS; see below. */
const DETACHED = 'detached';

const feed = feedFromArgv(process.argv);
if (feed) await feed();
else if (process.platform === 'darwin' && process.argv[2] !== DETACHED) {
  // While a process that Finder started lives, opening the app again only points at it, and its Dock icon never answers.
  // So that process hands over to one Finder does not know, and every opening is a new start, as on Windows.
  Bun.spawn([process.execPath, DETACHED], { detached: true, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' }).unref();
  process.exit(0);
} else {
  const { VelopackApp } = await import('velopack');
  let restarted = false;
  // First, because the installer and updater run this executable with hook arguments and Velopack then ends the process.
  VelopackApp.build()
    .setAutoApplyOnStartup(false)
    .onRestarted(() => (restarted = true))
    .run();
  const { runApp } = await import('./app');
  await runApp({ restarted });
}
