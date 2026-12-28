/** The Live view tab: saves where the crew's live page is, starts and stops the feed that pushes a game to the crew's live page, and shows the feed's log, which names the host. */

import { FEED_SPORTS, type LiveTarget } from '@dtv/api';
import { useEffect, useState } from 'react';
import { Button, Input, Label, TextField } from 'react-aria-components';
import { reasonOf } from '../app/commands';
import { useController } from '../app/context';
import { useStream } from '../app/streams';
import { FeedLog, FeedState, GameSelect, useCall, useGameChoice } from './shared';

/** The live page's URL and key, kept on the server's disk. The key is never shown again, only replaced. */
function TargetForm({ running }: { readonly running: boolean }) {
  const { api } = useController();
  const [target, setTarget] = useState<LiveTarget | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api.tools.liveview.target().then(
      (value) => current && setTarget(value),
      (failure) => current && setError(reasonOf(failure)),
    );
    return () => void (current = false);
  }, [api]);

  const edited = () => {
    setState('idle');
    setError(null);
  };
  const save = async () => {
    setState('saving');
    setError(null);
    try {
      setTarget(await api.tools.liveview.setTarget({ url: url ?? target?.url ?? '', key }));
      setUrl(null);
      setKey('');
      setState('saved');
    } catch (failure) {
      setError(reasonOf(failure));
      setState('idle');
    }
  };
  const changed = (url !== null && url !== target?.url) || key !== '';
  const hint = state === 'saved'
    ? `Saved on the server${running ? ', and the feed restarted' : ''}.`
    : target && !target.saved && target.url
      ? "These come from the server's environment. Saving here replaces them."
      : 'Saved on the server, not in this browser, and never uploaded with the database.';

  return (
    <form
      aria-label="Live page"
      className="tool-target"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && state !== 'saving') void save();
      }}
    >
      <div className="tool-form">
        <TextField className="field tool-file" value={url ?? target?.url ?? ''} onChange={(value) => (setUrl(value), edited())}>
          <Label>Live page URL</Label>
          <Input className="mono" placeholder="https://…/api/push" spellCheck={false} autoComplete="off" />
        </TextField>
        <TextField className="field tool-key" type="password" value={key} onChange={(value) => (setKey(value), edited())}>
          <Label>Key</Label>
          <Input className="mono" placeholder={target?.hasKey ? 'Saved. Type to replace it' : ''} autoComplete="new-password" />
        </TextField>
        <Button className="button" type="submit" isDisabled={!changed || state === 'saving'}>
          Save
        </Button>
      </div>
      <p className="hint">{hint}</p>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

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
      <TargetForm running={running} />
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
