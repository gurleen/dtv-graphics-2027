/** The contract, implemented as thin calls into the store, and the WebSocket that serves it. No logic lives here. */

import { type AppStatus, contract } from '@dtv/api';
import { implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/bun-ws';
import type { AppService, StepResult } from './app';
import type { Feeds } from './feeds';
import type { OutOfTown } from './out-of-town';
import type { Store } from './store';

/** Who sent a call, from the socket's `?client=` label: a name for the journal, not authentication. */
export interface CallContext {
  readonly client: string;
}

const os = implement(contract).$context<CallContext>();

/** oRPC passes a signal on every streamed call; this one stands in where the types allow none. */
const NEVER = new AbortController().signal;

/** An app step's status, or its refusal as the contract's error. */
async function step(result: Promise<StepResult>, errors: { UNAVAILABLE(options: { data: { detail: string } }): Error }): Promise<AppStatus> {
  const done = await result;
  if (done.ok) return done.status;
  throw errors.UNAVAILABLE({ data: { detail: done.detail } });
}

export function createRouter(store: Store, feeds: Feeds, app: AppService, outOfTown: OutOfTown) {
  return os.router({
    data: {
      watch: os.data.watch.handler(({ signal }) => store.watchData(signal ?? NEVER)),
      apply: os.data.apply.handler(({ input, context, errors }) => {
        const result = store.applyEdits(context.client, input);
        if (result.ok) return { revision: result.revision, skipped: result.skipped };
        const data = { detail: result.detail };
        if (result.reason === 'conflict') throw errors.CONFLICT({ data });
        if (result.reason === 'duplicate') throw errors.DUPLICATE({ data });
        if (result.reason === 'inconsistent') throw errors.INCONSISTENT({ data });
        throw errors.INVALID_REFERENCE({ data });
      }),
      planRoster: os.data.planRoster.handler(({ input }) => store.planRoster(input)),
      load: os.data.load.handler(async ({ input, context, errors }) => {
        const result = await store.loadSportsdataverse(context.client, input);
        if (result.ok) return result.report;
        const data = { detail: result.detail };
        if (result.reason === 'unavailable') throw errors.UNAVAILABLE({ data });
        if (result.reason === 'conflict') throw errors.CONFLICT({ data });
        if (result.reason === 'duplicate') throw errors.DUPLICATE({ data });
        if (result.reason === 'inconsistent') throw errors.INCONSISTENT({ data });
        throw errors.INVALID_REFERENCE({ data });
      }),
    },
    game: {
      watch: os.game.watch.handler(({ input, signal }) => store.watchGame(input.game, signal ?? NEVER)),
      apply: os.game.apply.handler(({ input, context, errors }) => {
        const result = store.applyGame(context.client, input);
        if (result.ok) return { revision: result.revision, live: result.live };
        if (result.reason === 'not-authority') throw errors.NOT_AUTHORITY({ data: { group: result.group } });
        if (result.reason === 'not-in-game') throw errors.NOT_IN_GAME({ data: { player: result.player } });
        throw errors.NO_GAME();
      }),
    },
    show: {
      watch: os.show.watch.handler(({ input, signal }) => store.watchShow(input.operator, signal ?? NEVER)),
      command: os.show.command.handler(({ input, context, errors }) => {
        const result = store.command(context.client, input);
        if (result.ok) return { revision: result.revision, changed: result.changed };
        throw errors.REJECTED({ data: { reason: result.reason } });
      }),
    },
    tools: {
      statcrew: {
        watch: os.tools.statcrew.watch.handler(({ signal }) => feeds.statcrew.watch(signal ?? NEVER)),
        start: os.tools.statcrew.start.handler(async ({ input, errors }) => {
          const result = await feeds.statcrew.start(input);
          if (result.ok) return result.feed;
          throw { 'no-game': errors.NO_GAME, 'no-file': errors.NO_FILE }[result.reason]();
        }),
        stop: os.tools.statcrew.stop.handler(() => feeds.statcrew.stop()),
      },
      allsport: {
        watch: os.tools.allsport.watch.handler(({ signal }) => feeds.allsport.watch(signal ?? NEVER)),
        start: os.tools.allsport.start.handler(async ({ input, errors }) => {
          const result = await feeds.allsport.start(input);
          if (result.ok) return result.feed;
          throw { 'no-game': errors.NO_GAME, 'no-port': errors.NO_PORT }[result.reason]();
        }),
        stop: os.tools.allsport.stop.handler(() => feeds.allsport.stop()),
        ports: os.tools.allsport.ports.handler(() => feeds.ports()),
      },
      liveview: {
        watch: os.tools.liveview.watch.handler(({ signal }) => feeds.liveview.watch(signal ?? NEVER)),
        start: os.tools.liveview.start.handler(async ({ input, errors }) => {
          const result = await feeds.liveview.start(input);
          if (result.ok) return result.feed;
          throw { 'no-game': errors.NO_GAME, 'not-configured': errors.NOT_CONFIGURED }[result.reason]();
        }),
        stop: os.tools.liveview.stop.handler(() => feeds.liveview.stop()),
        target: os.tools.liveview.target.handler(() => feeds.liveTarget.status()),
        setTarget: os.tools.liveview.setTarget.handler(async ({ input, errors }) => {
          const result = await feeds.liveTarget.save(input);
          if (result.ok) return result.target;
          throw errors.INVALID({ data: { detail: result.detail } });
        }),
      },
    },
    app: {
      watch: os.app.watch.handler(({ signal }) => app.watch(signal ?? NEVER)),
      check: os.app.check.handler(({ errors }) => step(app.check(), errors)),
      download: os.app.download.handler(({ errors }) => step(app.download(), errors)),
      install: os.app.install.handler(({ errors }) => step(app.install(), errors)),
      goBack: os.app.goBack.handler(({ errors }) => step(app.goBack(), errors)),
      pullDatabase: os.app.pullDatabase.handler(({ errors }) => step(app.pullDatabase(), errors)),
      quit: os.app.quit.handler(({ errors }) => step(app.quit(), errors)),
    },
    outOfTown: {
      watch: os.outOfTown.watch.handler(({ signal }) => outOfTown.watch(signal ?? NEVER)),
      setLink: os.outOfTown.setLink.handler(({ input, errors }) => {
        const result = outOfTown.setLink(input.game, input.url);
        if (result.ok) return outOfTown.board();
        throw errors.INVALID({ data: { detail: result.detail } });
      }),
      setShown: os.outOfTown.setShown.handler(({ input, errors }) => {
        const result = outOfTown.setShown(input.game, input.shown);
        if (result.ok) return outOfTown.board();
        throw errors.INVALID({ data: { detail: result.detail } });
      }),
      setFeatured: os.outOfTown.setFeatured.handler(({ input, errors }) => {
        const result = outOfTown.setFeatured(input.game);
        if (result.ok) return outOfTown.board();
        throw errors.INVALID({ data: { detail: result.detail } });
      }),
    },
    output: {
      watch: os.output.watch.handler(({ input, signal }) => store.watchOutput(input.bus, signal ?? NEVER)),
    },
  });
}

/** `websocket` for `Bun.serve`, upgraded with `data: { client }`. */
export function rpcWebSocket(store: Store, feeds: Feeds, app: AppService, outOfTown: OutOfTown): Bun.WebSocketHandler<CallContext> {
  const handler = new RPCHandler(createRouter(store, feeds, app, outOfTown));
  return {
    data: {} as CallContext,
    // A World snapshot is about 430 KB of JSON and 34 KB compressed.
    perMessageDeflate: true,
    message(ws, message) {
      // A frame oRPC cannot decode rejects here; it fails that frame, not the server.
      handler.message(ws, message, { context: ws.data }).catch((error: unknown) => {
        console.error(`rpc: dropped a frame from ${ws.data.client}:`, error);
      });
    },
    close(ws) {
      handler.close(ws);
    },
  };
}
