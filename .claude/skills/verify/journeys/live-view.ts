#!/usr/bin/env bun
/**
 * The Tools page's Live view tab: alex opens #/tools/live-view, picks the seeded game, starts the feed, and a local
 * receiver standing in for the crew's page gets the game and then a new score. Stop ends it and nothing more arrives.
 * With `--unset`, against a server started without LIVE_PUSH_TOKEN, Start shows the NOT_CONFIGURED message inline.
 * The receiver takes port 8997, so the server must push there and nowhere else:
 *
 *   LIVE_PUSH_URL=http://localhost:8997/api/push LIVE_PUSH_TOKEN=verify-token .claude/skills/verify/scripts/dtv.sh up --port=8998
 *   .claude/skills/verify/journeys/live-view.ts --port=8998
 */

import { serveReceiver, type Snapshot } from '../../../../packages/live-view/scripts/receiver';
import { session } from '../scripts/lib';

const GAME = '2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb';
const TOKEN = 'verify-token';
const received: Snapshot[] = [];
serveReceiver({ port: 8997, token: TOKEN, accepted: (snapshot) => received.push(snapshot) });
const s = await session('live-view');

await s.run(async () => {
  const alex = await s.operator('alex', 'show');
  await alex.getByRole('link', { name: 'Tools' }).click();
  await alex.getByRole('tab', { name: 'Live view' }).click();
  await alex.waitForURL(/#\/tools\/live-view$/);
  await alex.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();

  const start = alex.getByRole('button', { name: /^(Start|Restart)$/ });
  const stop = alex.getByRole('button', { name: 'Stop' });
  const feedLog = () => alex.getByRole('log', { name: 'Live view log' }).innerText();
  await alex.getByRole('button', { name: /Game/ }).click();
  s.check((await alex.getByRole('option', { name: /Lehigh/ }).count()) === 0, 'the wrestling dual is not offered');
  await alex.getByRole('option', { name: /Saint Joseph's at Drexel/ }).click();
  await start.click();

  if (process.argv.includes('--unset')) {
    await alex.getByRole('alert').filter({ hasText: 'LIVE_PUSH_TOKEN' }).waitFor();
    s.check(await alex.getByRole('status').filter({ hasText: 'Stopped' }).isVisible(), 'an unset token refuses the start and names the variables');
    await s.shoot(alex, 'not-configured');
    return;
  }

  await alex.getByRole('status').filter({ hasText: /Running since/ }).waitFor();
  await s.until('the receiver gets the game', async () => received.at(-1)?.game.id, (id) => id === GAME);
  await s.until('the log names the host', feedLog, (text) => text.includes('first push reached localhost:8997'));
  s.check(!(await feedLog()).includes(TOKEN), 'the log does not hold the token');
  s.check(await start.isDisabled(), 'Start is disabled while running the same game');
  await s.shoot(alex, 'running');

  const score = (value: number) =>
    s.api.game.apply({ sport: 'basketball', gameId: GAME as never, source: 'operator' as never, commands: [{ type: 'score', side: 'home', value }] });
  await score(91);
  await s.until('a new score reaches the receiver', async () => received.at(-1)?.live.score.home, (home) => home === 91);

  await stop.click();
  await alex.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
  const atStop = received.length;
  await score(92);
  await Bun.sleep(1_500);
  s.check(received.length === atStop, 'nothing arrives after Stop');
  await s.shoot(alex, 'stopped');
});
