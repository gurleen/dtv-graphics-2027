/**
 * The installed app: the show server in one executable that Velopack installs and updates. `scripts/build.ts` builds it.
 * It also runs as each feed tool, when the server starts it as one.
 */

import { feedFromArgv } from './feeds';

const feed = feedFromArgv(process.argv);
if (feed) await feed();
else {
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
