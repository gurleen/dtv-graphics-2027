/** R2 and GitHub drop a large transfer now and then, so a release tries each one again before it gives up. */

/** Before each further try. */
const WAITS_MS = [5000, 10_000, 20_000, 40_000, 60_000] as const;

export const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Runs `attempt` until it does not throw, and says so each time it does. Throws what the last try threw. */
export async function retrying<T>(what: string, attempt: (tries: number) => Promise<T>, wait: (ms: number) => Promise<void> = Bun.sleep): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt(tries);
    } catch (error) {
      const ms = WAITS_MS[tries - 1];
      if (ms === undefined) throw new Error(`${what} failed ${tries} times. The last time: ${reasonOf(error)}`);
      console.warn(`${what} failed, trying again in ${ms / 1000} s: ${reasonOf(error)}`);
      await wait(ms);
    }
  }
}

/**
 * Waits for every one to end, then throws the first failure. An upload that runs on after the release has stopped could
 * replace a file of the release that is run next.
 */
export async function settled<T>(promises: readonly Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(promises);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  return results.map((result) => (result as PromiseFulfilledResult<T>).value);
}
