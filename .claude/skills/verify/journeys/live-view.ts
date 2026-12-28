#!/usr/bin/env bun
/**
 * The Tools page's Live view tab: alex opens #/tools/live-view and Start is refused, as nothing says where to push. Alex
 * saves a URL and key, which a reload keeps without showing the key, starts the feed, and a local receiver standing in
 * for the crew's page gets the game and then a new score. A wrong key saved while it runs restarts the feed, whose log
 * says so, and the right one mends it. Stop ends it and nothing more arrives. The receiver takes port 8997.
 *
 *   .claude/skills/verify/scripts/dtv.sh up --port=8998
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

  await alex.getByRole('alert').filter({ hasText: "Save the live page's URL and key first" }).waitFor();
  s.check(await alex.getByRole('status').filter({ hasText: 'Stopped' }).isVisible(), 'without a URL and key the start is refused');
  await s.shoot(alex, 'not-configured');

  const form = alex.getByRole('form', { name: 'Live page' });
  const url = form.getByLabel('Live page URL');
  const key = form.getByLabel('Key');
  const save = form.getByRole('button', { name: 'Save' });
  s.check(await save.isDisabled(), 'Save waits for a change');
  await url.fill('localhost:8997');
  await key.fill(TOKEN);
  await save.click();
  await form.getByRole('alert').filter({ hasText: 'must start with https://' }).waitFor();
  s.check(true, 'an address without https:// is refused inline');
  await url.fill('http://localhost:8997');
  await save.click();
  await form.getByText('Saved on the server.').waitFor();
  s.check((await url.inputValue()) === 'http://localhost:8997/api/push' && (await key.inputValue()) === '', 'it saves, fills in the push path and empties the key');
  await s.shoot(alex, 'saved');
  await alex.reload();
  await s.until('the URL after a reload', () => url.inputValue(), (value) => value === 'http://localhost:8997/api/push');
  s.check((await key.getAttribute('placeholder')) === 'Saved. Type to replace it' && !(await alex.content()).includes(TOKEN), 'a reload keeps both and never shows the key');
  s.check(!JSON.stringify(await s.api.tools.liveview.target()).includes(TOKEN), 'the API does not return the key');
  await alex.getByRole('button', { name: /Game/ }).click();
  await alex.getByRole('option', { name: /Saint Joseph's at Drexel/ }).click();
  await start.click();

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

  await key.fill('wrong-key');
  await key.press('Enter');
  await form.getByText('Saved on the server, and the feed restarted.').waitFor();
  await s.until('the log to say the key is wrong', feedLog, (text) => text.includes('check the key'));
  s.check(!(await feedLog()).includes('wrong-key'), 'a wrong key restarts the feed, whose log says so without the key');
  await s.shoot(alex, 'wrong-key');
  await key.fill(TOKEN);
  await save.click();
  await s.until('the right key to land', feedLog, (text) => text.includes('first push reached'));

  await stop.click();
  await alex.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
  const atStop = received.length;
  await score(92);
  await Bun.sleep(1_500);
  s.check(received.length === atStop, 'nothing arrives after Stop');
  await s.shoot(alex, 'stopped');
});
