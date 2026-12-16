/** The Live view tab: starts and stops the feed that pushes a game to the crew's live page, and shows the feed's log, which names the host. */

import { FEED_SPORTS } from '@dtv/api';
import { Button } from 'react-aria-components';
import { useController } from '../app/context';
import { useStream } from '../app/streams';
import { FeedLog, FeedState, GameSelect, useCall, useGameChoice } from './shared';

export function LiveViewTool() {
  const { api } = useController();
  const feed = useStream((signal) => api.tools.liveview.watch(undefined, { signal }), [api]);
  const { games, game, choose } = useGameChoice(feed, FEED_SPORTS.liveview);
  const { call, busy, error, setError } = useCall();

  const running = feed?.state === 'running';
  const sameAsRunning = running && game === feed.game;

  if (!feed) return <p className="loading">Loading…</p>;

  return (
    <section className="tool" aria-label="Live view">
      <h2>Live view</h2>
      <p className="hint">
        While it runs, the crew's live page follows this game: score, clock, box score, and plays while StatCrew runs for the same game. The whole crew sees the last game started here. It only reads the game, so it runs beside the other tools. The log names the host it pushes to.
      </p>
      <FeedState feed={feed} />
      <div className="tool-form">
        <GameSelect
          games={games}
          game={game}
          onChange={(id) => {
            choose(id);
            setError(null);
          }}
        />
        <Button className="button primary" isDisabled={busy || !game || sameAsRunning} onPress={() => call(() => api.tools.liveview.start({ game: game as never }))}>
          {running && !sameAsRunning ? 'Restart' : 'Start'}
        </Button>
        <Button className="button" isDisabled={busy || !running} onPress={() => call(() => api.tools.liveview.stop())}>
          Stop
        </Button>
      </div>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <FeedLog feed={feed} label="Live view log" />
    </section>
  );
}
