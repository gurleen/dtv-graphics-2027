/**
 * The controller's frame: one connection per page, named for this browser's operator; the
 * World and the show view every page reads; the top bar; and the route, `#/show`, `#/scorebug`, `#/out-of-town`, `#/data` or `#/tools`.
 */

import { type Api, connect, first } from '@dtv/api';
import { indexWorld } from '@dtv/domain';
import { GRAPHICS } from '@dtv/graphics';
import { OperatorId } from '@dtv/playout';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DataPage } from '../data';
import { OutOfTownPage } from '../out-of-town/page';
import { ScorebugPage } from '../scorebug/page';
import { ShowPage } from '../show/page';
import { ToolsPage } from '../tools/page';
import { CommandsProvider } from './commands';
import { type Controller, ControllerContext } from './context';
import { NameDialog } from './name';
import { storedOperator } from './operator';
import { StreamStatusContext, useStream, useStreamStatus } from './streams';
import { TopBar } from './topbar';

const RPC = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/rpc`;

export type Route = 'show' | 'scorebug' | 'out-of-town' | 'data' | 'tools';

const routeOf = (hash: string): Route =>
  hash === '#/data' ? 'data' : hash === '#/scorebug' ? 'scorebug' : hash === '#/out-of-town' ? 'out-of-town' : hash === '#/tools' || hash.startsWith('#/tools/') ? 'tools' : 'show';

/** The page the hash names, and the hash itself, which the Tools page reads its tab from. */
function useHash(): string {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const changed = () => setHash(location.hash);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return hash;
}

export function Shell() {
  const [operator] = useState(storedOperator);
  return operator ? <Connected operator={operator} /> : <FirstVisit />;
}

/** The first visit asks for a name before anything connects as an operator. */
function FirstVisit() {
  const [connected, setConnected] = useState<readonly OperatorId[]>([]);
  useEffect(() => {
    // A throwaway viewer reads who is connected; it is listed for the moment it takes.
    const { api, close } = connect({ url: RPC, client: 'controller-setup' });
    const probe = OperatorId.parse(`setup-${crypto.randomUUID().slice(0, 8)}`);
    first((signal) => api.show.watch({ operator: probe }, { signal }))
      .then((view) => setConnected(view.operators.filter((operator) => operator !== probe)))
      .catch(() => {})
      .finally(close);
  }, []);
  return <NameDialog current={null} connected={connected} />;
}

function Connected(props: { readonly operator: OperatorId }) {
  const [connection] = useState(() => connect({ url: RPC, client: props.operator }));
  useEffect(() => () => connection.close(), [connection]);
  const { status, report } = useStreamStatus();
  return (
    <StreamStatusContext.Provider value={report}>
      <CommandsProvider api={connection.api}>
        <Pages api={connection.api} operator={props.operator} status={status} />
      </CommandsProvider>
    </StreamStatusContext.Provider>
  );
}

function Pages(props: { readonly api: Api; readonly operator: OperatorId; readonly status: Controller['status'] }) {
  const { api, operator } = props;
  const snapshot = useStream((signal) => api.data.watch(undefined, { signal }), [api]);
  const world = useMemo(() => (snapshot ? indexWorld(snapshot) : null), [snapshot]);
  const show = useStream((signal) => api.show.watch({ operator }, { signal }), [api, operator]);
  const outOfTown = useStream((signal) => api.outOfTown.watch(undefined, { signal }), [api]);
  const app = useStream((signal) => api.app.watch(undefined, { signal }), [api]);
  const [loadedFrom, setLoadedFrom] = useState<string | null>(null);
  if (app?.version && !loadedFrom) setLoadedFrom(app.version);
  const outdated = Boolean(app?.version && loadedFrom && app.version !== loadedFrom);
  // A pull replaces every row and starts the revisions over, so an edit open on the old data must not be saved.
  const pulledAt = app ? app.pulledAt : undefined;
  const loadedPull = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (pulledAt === undefined) return;
    if (loadedPull.current === undefined || pulledAt === null) loadedPull.current = pulledAt;
    else if (loadedPull.current !== pulledAt) location.reload();
  }, [pulledAt]);
  const hash = useHash();
  const route = routeOf(hash);
  const controller: Controller = { api, operator, world, revision: world?.revision ?? null, status: props.status, registry: GRAPHICS, show, outOfTown, app, outdated };
  return (
    <ControllerContext.Provider value={controller}>
      <div className="app" data-route={route}>
        <TopBar route={route} />
        <main className="page">
          {route === 'data' ? <DataPage /> : route === 'tools' ? <ToolsPage hash={hash} /> : route === 'scorebug' ? <ScorebugPage /> : route === 'out-of-town' ? <OutOfTownPage /> : <ShowPage />}
        </main>
      </div>
    </ControllerContext.Provider>
  );
}
