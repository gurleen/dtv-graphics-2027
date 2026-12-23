/**
 * The feed tools inside the app's one executable. The server starts a tool as a child process, and an installed app
 * has no Bun or source files to start it with, so the child is this executable again with the tool's name first.
 */

import type { FeedTool } from '@dtv/server';

const PREFIX = 'feed:';

/** Each runs its tool on import, reading `process.argv` as it does when run by hand. */
const TOOLS: Readonly<Record<FeedTool, () => Promise<unknown>>> = {
  statcrew: () => import('../../../packages/live-statcrew/src/main'),
  allsport: () => import('../../../packages/live-allsport/src/main'),
  view: () => import('../../../packages/live-view/src/main'),
};

export const feedCommand = (tool: FeedTool, args: readonly string[]) => [process.execPath, `${PREFIX}${tool}`, ...args];

/** The tool this process was started to be, with its name taken off `argv`; null for the app itself. */
export function feedFromArgv(argv: string[]): (() => Promise<unknown>) | null {
  const name = argv[2]?.startsWith(PREFIX) ? argv[2].slice(PREFIX.length) : null;
  if (name === null || !Object.hasOwn(TOOLS, name)) return null;
  argv.splice(2, 1);
  return TOOLS[name as FeedTool];
}
