/**
 * The installed app's controls as the router sees them. `apps/desktop` supplies the updater; this adds what must stop
 * before the server may go away, and refuses a step that cannot run. From a checkout there is no updater, and every
 * step is refused.
 */

import type { AppStatus } from '@dtv/api';
import type { Feeds } from './feeds';
import type { Store } from './store';

/** What the installed app itself knows and does. A method that throws shows its message to the operator. */
export interface AppControl {
  status(): Omit<AppStatus, 'busy'>;
  onChange(listener: () => void): () => void;
  check(): Promise<void>;
  download(): Promise<void>;
  /** These three resolve once the step is certain, and the process ends shortly after. */
  install(): Promise<void>;
  goBack(): Promise<void>;
  quit(): Promise<void>;
  /** Downloads the shared database, calls `mayStop`, which throws if the server must stay up, then serves it soon after resolving. */
  pullDatabase(mayStop: () => void): Promise<void>;
}

export type StepResult = { readonly ok: true; readonly status: AppStatus } | { readonly ok: false; readonly detail: string };

export type AppService = { readonly [Step in 'check' | 'download' | 'install' | 'goBack' | 'pullDatabase' | 'quit']: () => Promise<StepResult> } & {
  watch(signal: AbortSignal): AsyncGenerator<AppStatus, void>;
};

const CHECKOUT: Omit<AppStatus, 'busy'> = {
  version: null, data: null, task: null, progress: null, available: null, downloaded: false, checkedAt: null, previous: null, notice: null, pulledAt: null,
};

const TASKS = { checking: 'checking', downloading: 'downloading', installing: 'installing', pulling: 'pulling the database', replacing: 'replacing the database' } as const;

const FEED_NAMES = { statcrew: 'StatCrew', allsport: 'AllSport', liveview: 'Live view' } as const;

export function createAppService(options: {
  readonly feeds: Pick<Feeds, keyof typeof FEED_NAMES>;
  readonly store: Pick<Store, 'status' | 'onChange'>;
  readonly control?: AppControl;
}): AppService {
  const { feeds, store, control } = options;
  const supervisors = Object.keys(FEED_NAMES) as (keyof typeof FEED_NAMES)[];

  const status = (): AppStatus => ({
    ...(control?.status() ?? CHECKOUT),
    busy: [
      ...(store.status().onAir ? ['A graphic is on program'] : []),
      ...supervisors.filter((name) => feeds[name].feed().state === 'running').map((name) => `${FEED_NAMES[name]} is running`),
    ],
  });

  const mayStop = () => {
    const { busy } = status();
    if (busy.length) throw new Error(`${busy.join('. ')}. Stop that first.`);
  };

  const step = (run: (control: AppControl) => Promise<void>, needs: { readonly idle?: boolean; readonly anyTask?: boolean } = {}) => async (): Promise<StepResult> => {
    if (!control) return { ok: false, detail: 'This server runs from a checkout. Update it with git pull.' };
    const { task } = status();
    if (task && !(needs.anyTask && task !== 'installing' && task !== 'replacing')) return { ok: false, detail: `The app is already ${TASKS[task]}` };
    try {
      if (needs.idle) mayStop();
      await run(control);
      return { ok: true, status: status() };
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  };

  return {
    check: step((app) => app.check()),
    download: step((app) => app.download()),
    install: step((app) => app.install(), { idle: true }),
    goBack: step((app) => app.goBack(), { idle: true }),
    // The download takes a while, and the show goes on meanwhile, so what must stop is asked again after it.
    pullDatabase: step((app) => app.pullDatabase(mayStop), { idle: true }),
    quit: step((app) => app.quit(), { anyTask: true }),

    async *watch(signal) {
      let sent: string | undefined;
      let wake: (() => void) | null = null;
      const listener = () => wake?.();
      const ends = [store.onChange(['show'], listener), ...supervisors.map((name) => feeds[name].onChange(listener))];
      if (control) ends.push(control.onChange(listener));
      signal.addEventListener('abort', listener);
      try {
        while (!signal.aborted) {
          const value = status();
          const key = JSON.stringify(value);
          if (key !== sent) {
            sent = key;
            yield value;
            continue;
          }
          await new Promise<void>((resolve) => (wake = resolve));
          wake = null;
        }
      } finally {
        for (const end of ends) end();
        signal.removeEventListener('abort', listener);
      }
    },
  };
}
