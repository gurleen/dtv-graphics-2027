/** What a person at the machine sees: the app has no window, so it opens pages in the default browser. */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Opens a URL or a file. DTV_NO_BROWSER stops it, for a test. */
export function openInBrowser(target: string) {
  if (process.env.DTV_NO_BROWSER) return;
  const command = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', target] : ['open', target];
  Bun.spawn(command, { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' }).unref();
}

const escape = (text: string) => text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

/** A page that says why the app is not running, for a start with no server to say it. */
export function showProblem(data: string, title: string, lines: readonly string[]) {
  const file = join(data, 'problem.html');
  writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><title>${escape(title)}</title><style>body{font:16px/1.5 system-ui;max-width:44em;margin:4em auto;padding:0 1em}</style>` +
      `<h1>${escape(title)}</h1>${lines.map((line) => `<p>${escape(line)}</p>`).join('')}`,
  );
  openInBrowser(file);
}

/** What answers on `port`: this app or another DTV server, something else, or nothing. */
export async function whoIsOn(port: number): Promise<'dtv' | 'other' | 'nobody'> {
  try {
    // Asking for the port answers at once, where a connection to a closed port takes Windows about two seconds to refuse.
    await Bun.serve({ port, fetch: () => new Response() }).stop(true);
    return 'nobody';
  } catch {
    const page = await fetch(`http://localhost:${port}/status`, { signal: AbortSignal.timeout(3_000) }).then((response) => response.text(), () => '');
    return page.includes('<title>DTV server</title>') ? 'dtv' : 'other';
  }
}
