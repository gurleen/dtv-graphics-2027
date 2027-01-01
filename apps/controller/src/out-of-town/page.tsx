/**
 * The Out of Town page: the conference's other games today, each with the HLS link of its stream and whether the full
 * screen graphic shows its video or its score. One game at a time can be featured, in the large box. Both graphics air from the top of the list; my preview, Take and program
 * are beside it. A stream plays from the moment it has a link, shown or not.
 */

import type { OutOfTownBoard } from '@dtv/api';
import { type EspnGameId, isProgramOf, type Side } from '@dtv/domain';
import type { ShowView } from '@dtv/playout';
import { type ClipboardEvent, type FormEvent, useEffect, useState } from 'react';
import { Button, Input, TextField, ToggleButton } from 'react-aria-components';
import { reasonOf } from '../app/commands';
import { useController } from '../app/context';
import { CueRow, direct, Rail, useBound } from '../scorebug/cues';
import { useGame } from '../show/game';
import '../show/show.css';
import './out-of-town.css';
import { Thumbnail, type ThumbnailState } from './thumbnail';

type Game = OutOfTownBoard['games'][number];

const FULL_SCREEN = direct('basketball-v2/out-of-town-board', {});
const CARD = direct('basketball-v2/out-of-town-card', {});

export function OutOfTownPage() {
  const { show: view, world } = useController();
  if (!view || !world) return <p className="loading">Connecting…</p>;
  if (!view.game) return <p className="loading">No game is active. Activate one on the Show page.</p>;
  const game = world.get('game', view.game.id);
  if (game && !isProgramOf(game.program, 'basketball')) return <p className="loading">The Out of Town graphics are for basketball. The active game is not.</p>;
  return (
    <div className="out-of-town-page show-portal">
      <Games view={view} />
      <Rail view={view} clears="card" />
    </div>
  );
}

function Games(props: { readonly view: ShowView }) {
  const { outOfTown: board } = useController();
  const live = useGame(props.view.game!.id);
  const fullScreen = useBound(FULL_SCREEN, live);
  const card = useBound(CARD, live);
  const games = board?.games ?? [];
  const [playing, setPlaying] = useState<ReadonlySet<string>>(new Set());
  const [onPlaying] = useState(() => (id: string, plays: boolean) =>
    setPlaying((current) => {
      if (current.has(id) === plays) return current;
      const next = new Set(current);
      if (plays) next.add(id);
      else next.delete(id);
      return next;
    }),
  );
  const shown = games.filter((game) => game.video?.shown && playing.has(game.id)).length;
  return (
    <section className="panel games" aria-label="Out of town games">
      <header className="panel-header">
        <h2>
          Out of town{' '}
          <span className="muted">
            · {games.length} {games.length === 1 ? 'game' : 'games'}
            {board?.day && ` on ${dayName(board.day)}`}
          </span>
        </h2>
        <Freshness board={board} />
      </header>
      <div className="out-of-town-cues">
        <CueRow view={props.view} name="Full screen" cueRef={FULL_SCREEN} bound={fullScreen} layer="card" text={() => `${shown} with video, ${games.length - shown} with the score`} />
        <CueRow view={props.view} name="Card" cueRef={CARD} bound={card} layer="card" text={() => 'Scores only'} />
      </div>
      <ul className="out-of-town-games">
        {games.map((game) => (
          <GameRow key={game.id} game={game} onPlaying={onPlaying} />
        ))}
      </ul>
      {board && games.length === 0 && !board.problem && <p className="empty">{board.checkedAt ? 'No other conference games that day.' : 'Asking ESPN for the games…'}</p>}
      <p className="hint">Every stream is silent. A hidden stream keeps playing, and its box shows the logos and the score. So does a box whose stream stops.</p>
      <p className="hint">
        For an OBS source that is always up, with every stream running, use <code>{`${location.origin}/renderer/out-of-town`}</code>. It follows this page whatever is on program. Airing the full screen from here starts its own copies, so the videos take a few seconds to come up.
      </p>
    </section>
  );
}

const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

function Freshness({ board }: { readonly board: OutOfTownBoard | null }) {
  if (!board) return null;
  const at = board.checkedAt && new Date(board.checkedAt).toLocaleTimeString('en-US');
  return (
    <span className="freshness" role="status" data-problem={board.problem ? true : undefined}>
      {board.problem ? `${board.problem}.${at ? ` Scores are from ${at}.` : ''}` : at && `ESPN scores at ${at}`}
    </span>
  );
}

function GameRow({ game, onPlaying }: { readonly game: Game; readonly onPlaying: (id: string, plays: boolean) => void }) {
  const { api } = useController();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<ThumbnailState | null>(null);
  const names = `${game.teams.away.name} at ${game.teams.home.name}`;

  // A link another operator sets replaces what this field shows, but not what is being typed here.
  useEffect(() => setDraft((current) => (current === game.link ? null : current)), [game.link]);

  const plays = stream?.state === 'playing';
  useEffect(() => {
    onPlaying(game.id, plays);
    return () => onPlaying(game.id, false);
  }, [game.id, plays, onPlaying]);

  const call = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      return true;
    } catch (failure) {
      setError(reasonOf(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const setLink = async (url: string | null) => {
    if (await call(() => api.outOfTown.setLink({ game: game.id as EspnGameId, url }))) setDraft(null);
  };
  const typed = (draft ?? game.link ?? '').trim();
  const changed = draft !== null && typed !== (game.link ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (changed && !busy) void setLink(typed || null);
  };
  // A link pasted into an empty field is the whole job, so it needs no second press.
  const paste = (event: ClipboardEvent) => {
    const text = event.clipboardData.getData('text').trim();
    if (typed || !/^https?:\/\/\S+$/.test(text)) return;
    event.preventDefault();
    setDraft(text);
    void setLink(text);
  };

  const shown = game.video?.shown ?? false;
  return (
    <li className="out-of-town-game" aria-label={names} data-hidden={(game.video && !shown) || undefined}>
      <Thumbnail url={game.video?.url ?? null} onState={setStream} />
      <div className="game-score">
        <TeamLine game={game} side="away" />
        <TeamLine game={game} side="home" />
      </div>
      <span className="game-clock">
        {game.period && <span>{game.period}</span>}
        <span>{game.clock}</span>
      </span>
      <form className="game-link" onSubmit={submit}>
        <TextField className="field" aria-label={`HLS link for ${names}`} value={draft ?? game.link ?? ''} onChange={(value) => (setDraft(value), setError(null))}>
          <Input className="mono" placeholder="Paste the HLS link (.m3u8)" spellCheck={false} autoComplete="off" onPaste={paste} />
        </TextField>
        <Button className="button" type="submit" isDisabled={!changed || busy}>
          Set
        </Button>
        <Button className="button" aria-label={`Remove the link for ${names}`} isDisabled={!game.link || busy} onPress={() => void setLink(null)}>
          Remove
        </Button>
        <Button
          className="button show-video"
          aria-label={`${shown ? 'Hide' : 'Show'} the video of ${names}`}
          isDisabled={!game.video || busy}
          onPress={() => void call(() => api.outOfTown.setShown({ game: game.id as EspnGameId, shown: !shown }))}
        >
          {shown ? 'Hide video' : 'Show video'}
        </Button>
        <ToggleButton
          className="button toggle feature"
          aria-label={`Feature ${names}`}
          data-on={game.featured || undefined}
          isSelected={game.featured}
          isDisabled={busy}
          onChange={(on) => void call(() => api.outOfTown.setFeatured({ game: on ? (game.id as EspnGameId) : null }))}
        >
          {game.featured ? 'Featured' : 'Feature'}
        </ToggleButton>
        <p className="game-state" role="status" data-problem={error || stream?.problem ? true : undefined}>
          {error ?? stateText(game, stream)}
        </p>
      </form>
    </li>
  );
}

function TeamLine({ game, side }: { readonly game: Game; readonly side: Side }) {
  const team = game.teams[side];
  return (
    <span className="team-line">
      <span className="team-name">{team.name}</span>
      <span className="mono">{game.score ? game.score[side] : (team.record ?? '')}</span>
    </span>
  );
}

function stateText(game: Game, stream: ThumbnailState | null): string {
  if (!game.video) return 'No stream. The box shows the score.';
  const place = game.video.shown ? 'on the full screen' : 'hidden';
  if (stream?.problem) return `${stream.problem}.`;
  if (stream?.state === 'playing') return `Playing, ${place}`;
  if (stream?.state === 'ended') return 'The stream has ended.';
  return `Connecting, ${place}`;
}
