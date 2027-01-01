/**
 * The other games of the active game's conference that day, for the Out of Town graphics: ESPN's scoreboard, asked
 * again and again, joined with the stream link an operator gave each game.
 *
 * The links are in a file of their own beside the database, never in it, because `db:push` uploads the database to a
 * public bucket and a link may carry its account's token.
 */

import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { OutOfTownBoard } from '@dtv/api';
import {
  easternDay, type EpochMs, EspnGameId, type GameId, type GameView, type OutOfTownGame, parseScoreboard, resolveGame, SchoolId, type ScoreboardGame, scoreboardPath, Url, type World,
} from '@dtv/domain';
import { z } from 'zod';
import type { Clock } from './store';
import { type Opened, streamPath } from './stream-relay';

const ESPN = 'https://site.api.espn.com';
/** ESPN answers 403 to Bun's own name, which `fetch` sends unless told otherwise. */
const USER_AGENT = 'scoreboard/1.0';
/** ESPN's own scoreboard page asks about as often, and its answer is good for ten seconds. */
const LIVE_MS = 10_000;
/** While nothing is being played and nothing starts soon. */
const QUIET_MS = 60_000;
const SOON_MS = 10 * 60_000;
const TIMEOUT_MS = 8000;
/** Links go with their day; a late game's are still wanted after midnight. */
const KEEP_LINKS_MS = 3 * 24 * 60 * 60_000;

/** Our own school: its conference is the one the graphics follow, home or away. */
const OURS = SchoolId.parse('drexel');

const Saved = z.object({
  /** Signs the relay's URLs; see stream-relay.ts. */
  key: z.string().min(16),
  links: z.record(z.string(), z.object({
    url: z.string(), shown: z.boolean(), at: z.number(),
    /** What the link opened, which may play on after the link has run out. See stream-relay.ts. */
    opened: z.object({ url: z.string(), text: z.string().nullable() }).optional(),
  })),
  /** ESPN's last answer and what was asked, so a restart while a graphic is on air changes nothing on screen. */
  /** Which game is in which box of the full screen, and the featured one. Null until a game is featured. */
  board: z.object({ path: z.string(), order: z.array(z.string()), featured: z.string() }).nullable().default(null),
  last: z.object({ path: z.string(), at: z.number(), games: z.array(z.custom<ScoreboardGame>((game) => typeof game === 'object' && game !== null && 'teams' in game)) }).nullable(),
});
type Saved = z.infer<typeof Saved>;

export type LinkResult = { readonly ok: true } | { readonly ok: false; readonly detail: string };

export interface OutOfTown {
  board(): OutOfTownBoard;
  /** Null takes the game's stream away. A new link keeps whether the game is shown. */
  setLink(game: EspnGameId, url: string | null): LinkResult;
  setShown(game: EspnGameId, shown: boolean): LinkResult;
  /** Gives a game the full screen's large box; null makes every box even again. */
  setFeatured(game: EspnGameId | null): LinkResult;
  /** The stream's own URL by its game, for the relay. */
  linkOf(game: string): string | null;
  /** The links of the games on the board, by game. */
  links(): ReadonlyMap<string, string>;
  openedOf(game: string): Opened | null;
  /** Ignored when the game has another link by now. */
  keepOpened(game: string, link: string, opened: Opened): void;
  readonly relayKey: string;
  /** The board now and after every change, newest only. */
  watch(signal: AbortSignal): AsyncGenerator<OutOfTownBoard, void>;
  /** Look again at which game is active: call it when the data or the show changes. */
  follow(): void;
  close(): void;
}

/** What is asked of ESPN for a game. */
interface Ask {
  readonly game: GameId;
  readonly day: string;
  readonly path: string;
  readonly program: GameView['program'];
  /** ESPN ids of the active game's teams. Their game is on the scorebug, not here. */
  readonly ours: readonly string[];
}

const nothing = (problem: string | null = null, game: GameId | null = null): { readonly ask: null; readonly game: GameId | null; readonly problem: string | null } => ({ ask: null, game, problem });

function askFor(world: World, id: GameId | null) {
  const view = id ? resolveGame(world, id) : undefined;
  if (!view) return nothing();
  const { away, home } = view.sides;
  const conference = [home, away].find((side) => side.school.id === OURS)?.conference ?? home.conference ?? away.conference;
  if (!conference) return nothing('Neither team has a conference', view.game.id);
  if (!conference.espnId) return nothing(`${conference.shortName} has no ESPN id`, view.game.id);
  const day = easternDay(view.game.startsAt);
  const path = scoreboardPath(view.program, conference.espnId, day);
  if (!path) return nothing('ESPN has no scoreboard for this sport', view.game.id);
  const ask: Ask = { game: view.game.id, day, path, program: view.program, ours: [away, home].flatMap((side) => side.school.espnId ?? []) };
  return { ask, game: view.game.id, problem: null };
}

export function createOutOfTown(options: {
  readonly file: string;
  readonly world: () => World;
  readonly activeGame: () => GameId | null;
  readonly clock: Clock;
  /** Told of the games after every change, for the graphics. */
  readonly publish: (game: GameId | null, games: readonly OutOfTownGame[]) => void;
  readonly origin?: string;
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
}): OutOfTown {
  const { file, clock } = options;
  const get = options.fetch ?? fetch;
  const origin = options.origin ?? ESPN;

  let saved: Saved;
  try {
    saved = Saved.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    saved = { key: randomBytes(24).toString('base64url'), links: {}, board: null, last: null };
  }
  const save = (change: Partial<Pick<Saved, 'links' | 'board' | 'last'>>) => {
    const next = { ...saved, ...change };
    saved = { ...next, links: Object.fromEntries(Object.entries(next.links).filter(([, link]) => clock.now() - link.at < KEEP_LINKS_MS)) };
    writeFileSync(`${file}.new`, JSON.stringify(saved, null, 2), { mode: 0o600 });
    renameSync(`${file}.new`, file);
  };

  let now = askFor(options.world(), options.activeGame());
  const resumed = now.ask && saved.last?.path === now.ask.path ? saved.last : null;
  let games: readonly ScoreboardGame[] = resumed?.games ?? [];
  let checkedAt: EpochMs | null = resumed?.at ?? null;
  let problem: string | null = null;
  let cancelTimer: (() => void) | null = null;
  let asking: AbortController | null = null;
  const listeners = new Set<() => void>();

  const videoOf = (id: EspnGameId): OutOfTownGame['video'] => {
    const link = saved.links[id];
    return link ? { url: Url.parse(streamPath(id, link.url)), shown: link.shown } : null;
  };
  /** The games by box. With none featured, in the order they start. A game ESPN adds later takes the last box. */
  const boxes = (): { readonly order: readonly string[]; readonly featured: string | null } => {
    const ids = games.map((game) => game.id as string);
    const { board } = saved;
    if (!board || board.path !== now.ask?.path || !ids.includes(board.featured)) return { order: ids, featured: null };
    const kept = board.order.filter((id) => ids.includes(id));
    return { order: [...kept, ...ids.filter((id) => !kept.includes(id))], featured: board.featured };
  };
  const onBoard = (): OutOfTownGame[] => {
    const { order, featured } = boxes();
    return games.map((game) => ({ ...game, video: videoOf(game.id), box: order.indexOf(game.id), featured: game.id === featured }));
  };
  const changed = () => {
    options.publish(now.game, onBoard());
    for (const listener of listeners) listener();
  };

  const wait = () => {
    const soon = clock.now() + SOON_MS;
    const live = problem !== null || games.some((game) => game.phase === 'live' || (game.phase === 'before' && Date.parse(game.startsAt) <= soon));
    cancelTimer = clock.at(clock.now() + (live ? LIVE_MS : QUIET_MS), () => void check());
  };

  const check = async () => {
    cancelTimer?.();
    cancelTimer = null;
    asking?.abort();
    const { ask } = now;
    if (!ask) return;
    const mine = (asking = new AbortController());
    try {
      const response = await get(`${origin}${ask.path}`, { headers: { accept: 'application/json', 'user-agent': USER_AGENT }, signal: AbortSignal.any([mine.signal, AbortSignal.timeout(TIMEOUT_MS)]) });
      if (!response.ok) throw new Error(`ESPN answered ${response.status}`);
      const { games: all, skipped } = parseScoreboard(await response.json(), ask.program);
      if (mine.signal.aborted) return;
      const others = all.filter((game) => !(ask.ours.includes(game.teams.away.espnId) && ask.ours.includes(game.teams.home.espnId)));
      checkedAt = clock.now();
      if (JSON.stringify(others) !== JSON.stringify(saved.last?.games)) save({ last: { path: ask.path, at: checkedAt, games: others } });
      games = others;
      problem = skipped.length ? `ESPN sent ${skipped.length} ${skipped.length === 1 ? 'game' : 'games'} this could not read` : null;
    } catch (error) {
      if (mine.signal.aborted) return;
      // The last scores stay up; the page says how old they are.
      problem = error instanceof Error && error.message.startsWith('ESPN answered') ? error.message : 'ESPN could not be reached';
    }
    changed();
    wait();
  };

  const settingOf = (game: EspnGameId) => games.some((each) => each.id === game) || game in saved.links;

  const service: OutOfTown = {
    board: () => ({
      game: now.game,
      day: now.ask?.day ?? null,
      games: onBoard().map((game) => ({ ...game, link: saved.links[game.id]?.url ?? null })),
      checkedAt,
      problem: now.problem ?? problem,
    }),
    setLink(game, url) {
      if (!settingOf(game)) return { ok: false, detail: 'That game is not on today’s scoreboard' };
      const { [game]: before, ...others } = saved.links;
      if (url === null || !url.trim()) {
        if (before) save({ links: others });
      } else {
        const typed = URL.parse(url.trim());
        if (!typed || !/^https?:$/.test(typed.protocol)) return { ok: false, detail: 'The link must start with https:// or http://' };
        const opened = before?.url === typed.href ? before.opened : undefined;
        save({ links: { ...others, [game]: { url: typed.href, shown: before?.shown ?? true, at: clock.now(), ...(opened ? { opened } : {}) } } });
      }
      changed();
      return { ok: true };
    },
    setShown(game, shown) {
      const link = saved.links[game];
      if (!link) return { ok: false, detail: 'That game has no stream link' };
      if (link.shown !== shown) {
        save({ links: { ...saved.links, [game]: { ...link, shown } } });
        changed();
      }
      return { ok: true };
    },
    setFeatured(game) {
      const { order, featured } = boxes();
      if (game === featured) return { ok: true };
      if (game === null) save({ board: null });
      else {
        const from = order.indexOf(game);
        if (from < 0 || !now.ask) return { ok: false, detail: 'That game is not on today’s scoreboard' };
        const next = [...order];
        // From one featured game to another the two trade boxes and nothing else moves.
        if (featured) [next[0], next[from]] = [next[from]!, next[0]!];
        else next.unshift(...next.splice(from, 1));
        save({ board: { path: now.ask.path, order: next, featured: game } });
      }
      changed();
      return { ok: true };
    },
    linkOf: (game) => (Object.hasOwn(saved.links, game) ? saved.links[game]!.url : null),
    links: () => new Map(games.flatMap(({ id }) => (saved.links[id] ? [[id, saved.links[id].url] as const] : []))),
    openedOf: (game) => (Object.hasOwn(saved.links, game) ? (saved.links[game]!.opened ?? null) : null),
    keepOpened(game, url, opened) {
      const link = Object.hasOwn(saved.links, game) ? saved.links[game]! : null;
      if (link?.url !== url || (link.opened?.url === opened.url && link.opened.text === opened.text)) return;
      save({ links: { ...saved.links, [game]: { ...link, opened } } });
    },
    relayKey: saved.key,
    async *watch(signal) {
      let dirty = true;
      let wake: (() => void) | null = null;
      const listener = () => {
        dirty = true;
        wake?.();
      };
      listeners.add(listener);
      signal.addEventListener('abort', listener);
      try {
        while (!signal.aborted) {
          if (!dirty) await new Promise<void>((resolve) => (wake = resolve));
          dirty = false;
          if (!signal.aborted) yield service.board();
        }
      } finally {
        listeners.delete(listener);
        signal.removeEventListener('abort', listener);
      }
    },
    follow() {
      const next = askFor(options.world(), options.activeGame());
      if (JSON.stringify(next) === JSON.stringify(now)) return;
      const same = next.ask !== null && now.ask !== null && next.ask.path === now.ask.path;
      now = next;
      // Another day or league: its games are not these. Two games of one day share them, less the two teams playing.
      if (!same) {
        games = [];
        checkedAt = null;
      }
      problem = null;
      changed();
      void check();
    },
    close() {
      cancelTimer?.();
      asking?.abort();
      now = nothing();
    },
  };
  changed();
  void check();
  return service;
}
