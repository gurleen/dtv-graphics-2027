/** The App tab: which version the show machine runs, updates, going back and pulling the shared database, each on a click, and Quit, as the app has no window of its own. */

import { useState } from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { reasonOf } from '../app/commands';
import { useController } from '../app/context';

const TASKS = { checking: 'Checking for updates…', downloading: 'Downloading', installing: 'Installing. The app comes back by itself…', pulling: 'Pulling the database', replacing: 'Switching to the pulled database…' } as const;

/** A button that runs `action` after a one-line confirm. */
function Confirmed(props: { readonly label: string; readonly question: string; readonly danger?: boolean; readonly isDisabled: boolean; readonly action: () => void }) {
  return (
    <DialogTrigger>
      <Button className={`button ${props.danger ? 'danger' : 'primary'}`} isDisabled={props.isDisabled}>
        {props.label}
      </Button>
      <Popover className="popover tools-portal" placement="bottom start">
        <Dialog className="confirm" aria-label={props.label}>
          {({ close }) => (
            <>
              <span>{props.question}</span>
              <Button
                className={`button ${props.danger ? 'danger' : 'primary'}`}
                onPress={() => {
                  close();
                  props.action();
                }}
              >
                {props.label}
              </Button>
              <Button className="button" onPress={close}>
                Cancel
              </Button>
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

export function AppTool() {
  const { api, app } = useController();
  const [error, setError] = useState<string | null>(null);
  const [quit, setQuit] = useState(false);
  const run = (step: () => Promise<unknown>) => async () => {
    setError(null);
    try {
      await step();
    } catch (failure) {
      setError(reasonOf(failure));
    }
  };

  if (!app) return <p className="loading">Loading…</p>;
  if (app.version === null) {
    return (
      <section className="tool" aria-label="App">
        <h2>App</h2>
        <p className="hint">This server runs from a checkout, not the installed app. Update it with git pull, and stop it where it was started.</p>
      </section>
    );
  }

  const working = app.task !== null;
  const blocked = app.busy.length > 0;
  const state = app.task
    ? `${TASKS[app.task]}${app.task === 'downloading' ? ` ${app.available}: ${app.progress ?? 0}%` : app.task === 'pulling' ? `: ${app.progress ?? 0}%` : ''}`
    : app.available
      ? app.downloaded
        ? `Version ${app.available} is downloaded and ready to install`
        : `Version ${app.available} is available`
      : app.checkedAt
        ? `Up to date, checked at ${new Date(app.checkedAt).toLocaleTimeString('en-GB')}`
        : 'Not checked for updates since the app started';

  return (
    <section className="tool" aria-label="App">
      <h2>App</h2>
      {app.notice && (
        <p className="tool-notice" role="alert">
          {app.notice}
        </p>
      )}
      <dl className="tool-facts">
        <dt>Version</dt>
        <dd>{app.version}</dd>
        <dt>Data folder</dt>
        <dd>{app.data}</dd>
      </dl>
      <p className="tool-state" data-state={working ? 'running' : 'stopped'} role="status">
        <span className="dot" aria-hidden="true" />
        {quit ? 'DTV Graphics has quit. Open it again on the show machine.' : state}
      </p>
      <div className="tool-form">
        <Button className="button" isDisabled={working || quit} onPress={run(() => api.app.check())}>
          Check for updates
        </Button>
        {app.available && !app.downloaded && (
          <Button className="button primary" isDisabled={working || quit} onPress={run(() => api.app.download())}>
            Download {app.available}
          </Button>
        )}
        {app.available && app.downloaded && (
          <Confirmed
            label={`Install ${app.available}`}
            question={`Install ${app.available}? Every operator and OBS lose the server for a few seconds.`}
            isDisabled={working || blocked || quit}
            action={run(() => api.app.install())}
          />
        )}
        {app.previous && (
          <Confirmed
            label={`Go back to ${app.previous}`}
            question={`Go back to ${app.previous}? If ${app.version} changed the database's layout, edits made since the update are taken out of the show.`}
            danger
            isDisabled={working || blocked || quit}
            action={run(() => api.app.goBack())}
          />
        )}
        <Confirmed
          label="Pull database"
          question="Replace this machine's database with the shared one? Every change made here since it was last uploaded leaves the show, and open controllers reload. The old database is kept as a backup."
          danger
          isDisabled={working || blocked || quit}
          action={run(() => api.app.pullDatabase())}
        />
        <Confirmed
          label="Quit"
          question="Quit DTV Graphics? OBS and every operator lose the server until it is opened again on the show machine."
          danger
          isDisabled={app.task === 'installing' || app.task === 'replacing' || quit}
          action={run(async () => {
            await api.app.quit();
            setQuit(true);
          })}
        />
      </div>
      {blocked && <p className="hint">{app.busy.join('. ')}. Stop that before pulling the database{app.downloaded || app.previous ? ' or changing versions' : ''}.</p>}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
