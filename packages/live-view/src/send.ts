/** One push over HTTPS, and the log lines that say when pushing starts to work, fails and recovers. */

import { z } from 'zod';
import type { LiveSnapshot } from './snapshot';

/** Under the heartbeat, so a receiver that hangs cannot hold back more than one. */
const ANSWER_WITHIN_MS = 10_000;

/** Where to push, from the environment. The token is checked here because `fetch` quotes a malformed header in its error. */
export const Target = z.object({
  LIVE_PUSH_URL: z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' }),
  LIVE_PUSH_TOKEN: z.string().regex(/^[\x21-\x7e]+$/, 'must be printable characters without spaces'),
}).transform((env) => ({ url: env.LIVE_PUSH_URL, token: env.LIVE_PUSH_TOKEN, host: new URL(env.LIVE_PUSH_URL).host }));
export type Target = z.infer<typeof Target>;

export type PushResult = { readonly ok: true } | { readonly ok: false; readonly reason: string; readonly issues: readonly string[] };

const Accepted = z.object({ id: z.string(), receivedAt: z.number() });
const Refused = z.object({ error: z.string(), issues: z.array(z.string()).default([]) });

const failed = (reason: string, issues: readonly string[] = []): PushResult => ({ ok: false, reason, issues });

export async function send(target: Target, snapshot: LiveSnapshot, signal: AbortSignal): Promise<PushResult> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(target.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${target.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(snapshot),
      signal: AbortSignal.any([signal, AbortSignal.timeout(ANSWER_WITHIN_MS)]),
      // Followed, a redirect to the site's sign-in page would answer 200.
      redirect: 'manual',
    });
    body = await response.json().catch((error) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    });
  } catch (error) {
    const { name, code, message } = error as { name?: string; code?: string | number; message?: string };
    return failed(name === 'TimeoutError' ? `no answer within ${ANSWER_WITHIN_MS / 1000} s` : typeof code === 'string' ? code : (message ?? String(error)));
  }
  if (response.status === 200) return Accepted.safeParse(body).success ? { ok: true } : failed('200, but not an answer from the live page; check LIVE_PUSH_URL');
  if (response.status === 401) return failed('401, the token is missing or wrong; check LIVE_PUSH_TOKEN');
  const refused = Refused.safeParse(body);
  return refused.success ? failed(`${response.status} ${refused.data.error}`, refused.data.issues) : failed(String(response.status));
}

/** Logs each change between working and failing, and each issue of a refused snapshot once until a push lands. */
export function createReporter(host: string, log: (message: string) => void) {
  let last: PushResult | null = null;
  const logged = new Set<string>();
  return (result: PushResult) => {
    if (result.ok) {
      if (!last?.ok) log(last ? `recovered, pushing to ${host} again` : `first push reached ${host}`);
      logged.clear();
    } else {
      if (last === null || last.ok || last.reason !== result.reason) log(`push to ${host} failed, retrying: ${result.reason}`);
      for (const issue of result.issues) {
        if (!logged.has(issue)) log(`  ${issue}`);
        logged.add(issue);
      }
    }
    last = result;
  };
}
