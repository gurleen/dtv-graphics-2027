/**
 * The one writer. Every change (data, live games, the show) goes through a method here,
 * which runs the pure rules, commits to SQLite in one transaction, and then wakes the
 * streams that read what changed. Each stream recomputes its value and sends it only if
 * it differs from the last one sent, so a slow consumer gets the newest value, never a
 * backlog.
 *
 * After a data commit the World is reloaded from the file rather than patched, so a
 * cascaded delete can never leave memory behind SQLite.
 */

import {
  backup, type CommitResult, commitEdits, commitLive, commitShowState, type Db, loadJournal, loadLive, loadShowState, loadSnapshot, type SkippedFields,
} from '@dtv/db';
import {
  applyLive, checkEdits, type EditBatch, type EpochMs, type GameApplyInput, type GameId, type GameLive, type HomeGames, indexWorld, nextLiveChange, parseRosterCsv, planRoster,
  type OutOfTownGame, type PlayerId, playerOutsideGame, type ProgramCode, PROGRAMS, type Revision, type RosterError, type RosterPlan, sameJson, SchoolId, type SdvLoadReport,
  type SeasonId, sportsdataverseEdits, type TeamId, VenueId, type World, type WorldSnapshot,
} from '@dtv/domain';
import { fetchSportsdataverse, type SdvFetcher } from '@dtv/sportsdataverse';
import {
  alwaysBus, type BusRef, checkCue, CommandId, EMPTY_SHOW, entryOf, type OperatorId, type OutputFrame, previewOf, project, type Registry, reduceShow, type ShowCommand,
  showContext, ShowState, type ShowView, SlotId, viewShow,
} from '@dtv/playout';
import { z } from 'zod';

export interface Clock {
  now(): EpochMs;
  /** Calls `fire` once at `time`; the returned function cancels it. */
  at(time: EpochMs, fire: () => void): () => void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  at: (time, fire) => {
    const timer = setTimeout(fire, Math.max(0, time - Date.now()));
    return () => clearTimeout(timer);
  },
};

/** What can change. Each stream wakes only on the topics its value reads. */
export type Topic = 'data' | 'live' | 'show' | 'clock' | 'presence' | 'outOfTown';

type Refused = { readonly ok: false; readonly reason: 'conflict' | 'invalid-reference' | 'duplicate' | 'inconsistent'; readonly detail: string };

export type DataResult = { readonly ok: true; readonly revision: Revision; readonly skipped: readonly SkippedFields[] } | Refused;

/** `unavailable`: a file could not be downloaded or read. */
export type LoadResult = { readonly ok: true; readonly report: SdvLoadReport } | Refused | { readonly ok: false; readonly reason: 'unavailable'; readonly detail: string };

/** The school whose home games a load adds, at its arena. */
const HOME_GAMES: HomeGames = { school: SchoolId.parse('drexel'), venue: VenueId.parse('daskalakis-athletic-center') };

export type GameResult =
  | { readonly ok: true; readonly revision: Revision; readonly live: GameLive }
  | { readonly ok: false; readonly reason: 'not-authority'; readonly group: string }
  | { readonly ok: false; readonly reason: 'not-in-game'; readonly player: PlayerId }
  | { readonly ok: false; readonly reason: 'no-game' };

export type CommandResult = { readonly ok: true; readonly revision: Revision; readonly changed: boolean } | { readonly ok: false; readonly reason: string };

export type RosterResult = { readonly ok: true; readonly plan: RosterPlan } | { readonly ok: false; readonly errors: readonly RosterError[] };

export interface Store {
  world(): World;
  activeGame(): GameId | null;
  applyEdits(actor: string, batch: EditBatch): DataResult;
  planRoster(input: { readonly team: TeamId; readonly season: SeasonId; readonly csv: string; readonly prune: boolean }): RosterResult;
  /** Downloads the program-season's sportsdataverse files and commits what they change as one import batch. */
  loadSportsdataverse(actor: string, input: { readonly program: ProgramCode; readonly season: SeasonId }): Promise<LoadResult>;
  applyGame(actor: string, input: GameApplyInput): GameResult;
  command(actor: string, input: { readonly id: CommandId; readonly command: ShowCommand }): CommandResult;
  /** The other games of `game`'s conference that day. Kept in memory: the service that reads them asks again after a restart. */
  setOutOfTown(game: GameId | null, games: readonly OutOfTownGame[]): void;
  watchData(signal: AbortSignal): AsyncGenerator<WorldSnapshot, void>;
  watchGame(game: GameId, signal: AbortSignal): AsyncGenerator<GameLive, void>;
  /** Lists `operator` as connected while the stream is open. */
  watchShow(operator: OperatorId, signal: AbortSignal): AsyncGenerator<ShowView, void>;
  watchOutput(bus: BusRef, signal: AbortSignal): AsyncGenerator<OutputFrame, void>;
  onChange(topics: readonly Topic[], listener: () => void): () => void;
  status(): { readonly revision: Revision; readonly gameId: string | null; readonly onAir: boolean; readonly operators: readonly OperatorId[]; readonly streams: number };
  close(): void;
}

/** How many show command ids the store answers from memory. */
const REMEMBERED_COMMANDS = 256;

const ShowJournalPayload = z.object({ id: CommandId });

export function createStore(options: {
  readonly db: Db;
  readonly registry: Registry;
  readonly clock: Clock;
  readonly backupDir: string;
  /** Where `loadSportsdataverse` gets its files; GitHub unless a test stubs it. */
  readonly sportsdataverse?: SdvFetcher;
}): Store {
  const { db, registry, clock } = options;
  const fetchSources = options.sportsdataverse ?? fetchSportsdataverse();

  let world = indexWorld(loadSnapshot(db));
  let lives = new Map(loadLive(db));
  let show = ShowState.parse(loadShowState(db) ?? EMPTY_SHOW);
  const showJournal = loadJournal(db, { kind: 'show', limit: REMEMBERED_COMMANDS });
  let showRevision = showJournal.at(-1)?.seq ?? world.revision;
  let liveRevision = loadJournal(db, { kind: 'live', limit: 1 }).at(-1)?.seq ?? world.revision;

  const answers = new Map<CommandId, CommandResult>();
  const remember = (id: CommandId, answer: CommandResult) => {
    answers.set(id, answer);
    if (answers.size > REMEMBERED_COMMANDS) answers.delete(answers.keys().next().value!);
  };
  for (const row of showJournal) {
    const payload = ShowJournalPayload.safeParse(row.payload);
    if (payload.success) remember(payload.data.id, { ok: true, revision: row.seq, changed: true });
  }

  let outOfTown: { readonly game: GameId | null; readonly games: readonly OutOfTownGame[] } = { game: null, games: [] };
  const presence = new Map<OperatorId, number>();
  const listeners = new Set<{ readonly topics: ReadonlySet<Topic>; readonly wake: () => void }>();
  const notify = (...topics: Topic[]) => {
    for (const listener of listeners) if (topics.some((topic) => listener.topics.has(topic))) listener.wake();
  };
  const onChange = (topics: readonly Topic[], wake: () => void) => {
    const listener = { topics: new Set(topics), wake };
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const max = (...revisions: Revision[]) => revisions.reduce((a, b) => (b > a ? b : a));
  const context = () => showContext({ world, gameId: show.gameId, live: (game) => lives.get(game), now: clock.now(), outOfTown: outOfTown.game === show.gameId ? outOfTown.games : [] });

  let cancelTimer: (() => void) | null = null;
  /** Whether a graphic that shows the time of day is on program or in any preview. */
  const showsTimeOfDay = () =>
    [show.program, ...Object.values(show.previews)].some((bus) => Object.values(bus).some((slot) => entryOf(registry, slot.graphic)?.ticks === 'second'));
  /**
   * One timer, at the earliest moment anything on screen changes: a live game's displayed
   * clock, or the next whole second while a time-of-day graphic is up. It runs again after
   * every change that could move that moment, a take or clear included.
   */
  const schedule = () => {
    cancelTimer?.();
    cancelTimer = null;
    const now = clock.now();
    const changes = [...lives.values()].flatMap((live) => nextLiveChange(live, now) ?? []);
    if (showsTimeOfDay()) changes.push((Math.floor(now / 1000) + 1) * 1000);
    if (!changes.length) return;
    cancelTimer = clock.at(Math.min(...changes), () => {
      notify('clock');
      schedule();
    });
  };
  schedule();

  /**
   * The newest value of `read`, now and after every change to `topics`, until `signal`
   * aborts. `key` decides whether a value differs from the last one sent; an undefined
   * value sends nothing.
   */
  async function* stream<T>(input: {
    readonly topics: readonly Topic[];
    readonly signal: AbortSignal;
    readonly read: () => T | undefined;
    readonly key: (value: T) => unknown;
  }): AsyncGenerator<T, void> {
    let dirty = true;
    let wake: (() => void) | null = null;
    const unsubscribe = onChange(input.topics, () => {
      dirty = true;
      wake?.();
    });
    const onAbort = () => wake?.();
    input.signal.addEventListener('abort', onAbort);
    try {
      let sent: unknown = Symbol('nothing sent');
      while (!input.signal.aborted) {
        if (!dirty) await new Promise<void>((resolve) => (wake = resolve));
        wake = null;
        dirty = false;
        if (input.signal.aborted) break;
        const value = input.read();
        if (value === undefined) continue;
        const key = input.key(value);
        if (key === sent) continue;
        sent = key;
        yield value;
      }
    } finally {
      unsubscribe();
      input.signal.removeEventListener('abort', onAbort);
    }
  }

  const commit = (actor: string, batch: EditBatch): CommitResult | Refused => {
    const problems = [...checkEdits(world, batch).map((problem) => problem.message), ...rundownProblems(registry, batch), ...showDeletions(show, batch)];
    if (problems.length) return { ok: false, reason: 'inconsistent', detail: problems.join('\n') };
    const result = commitEdits(db, { actor, at: clock.now(), batch });
    if (result.ok && result.revision !== world.revision) {
      world = indexWorld(loadSnapshot(db));
      lives = new Map(loadLive(db));
      // A commit can add or remove a game, and its live state with it.
      notify('data', 'live');
      schedule();
    }
    return result;
  };

  return {
    world: () => world,
    activeGame: () => show.gameId,

    applyEdits(actor, batch) {
      const result = commit(actor, batch);
      return result.ok ? { ok: true, revision: result.revision, skipped: result.skipped } : result;
    },

    async loadSportsdataverse(actor, { program, season }) {
      const started = performance.now();
      let sources;
      try {
        sources = await fetchSources(program, season);
      } catch (error) {
        return { ok: false, reason: 'unavailable', detail: error instanceof Error ? error.message : String(error) };
      }
      // Planned on the World as it is after the download, and committed before anything else can write.
      const inUse = heldStrings([...world.all('show'), ...lives.values(), show]);
      const plan = sportsdataverseEdits(world, sources, { program, season, gamesFor: HOME_GAMES, inUse });
      const result = commit(actor, { origin: 'import', edits: plan.edits });
      if (!result.ok) return result;
      const { revision, inserted, updated, deleted, skipped } = result;
      const ms = Math.round(performance.now() - started);
      return { ok: true, report: { program, season, revision, inserted, updated, deleted, skipped, warnings: plan.warnings, summary: plan.summary, ms } };
    },

    planRoster(input) {
      const parsed = parseRosterCsv(input.csv);
      if (!parsed.ok) return parsed;
      return { ok: true, plan: planRoster(world, { team: input.team, season: input.season, rows: parsed.rows, prune: input.prune }) };
    },

    applyGame(actor, input) {
      const game = world.get('game', input.gameId);
      if (!game || PROGRAMS[game.program].sport !== input.sport) return { ok: false, reason: 'no-game' };
      const now = clock.now();
      const before = lives.get(game.id);
      if (!before) return { ok: false, reason: 'no-game' };
      const outsider = playerOutsideGame(world, game, input);
      if (outsider) return { ok: false, reason: 'not-in-game', player: outsider };
      const result = applyLive(before, input, now);
      if (!result) return { ok: false, reason: 'no-game' };
      if (!result.ok) return { ok: false, reason: 'not-authority', group: result.group };
      const { live } = result;
      if (sameJson(live, before)) return { ok: true, revision: liveRevision, live };
      liveRevision = commitLive(db, { actor, at: now, live, payload: input });
      lives.set(game.id, live);
      notify('live');
      schedule();
      return { ok: true, revision: liveRevision, live };
    },

    command(actor, { id, command }) {
      const remembered = answers.get(id);
      if (remembered) return remembered;
      const result = reduceShow(show, command, { registry, context: context(), newSlotId: () => SlotId.parse(crypto.randomUUID()) });
      let answer: CommandResult;
      if (!result.ok) answer = { ok: false, reason: result.error };
      else if (!result.changed) answer = { ok: true, revision: showRevision, changed: false };
      else {
        if (command.type === 'activate') backup(db, options.backupDir, 'show');
        showRevision = commitShowState(db, { actor, at: clock.now(), state: result.state, payload: { id, command } });
        show = result.state;
        answer = { ok: true, revision: showRevision, changed: true };
        notify('show');
        schedule();
      }
      remember(id, answer);
      return answer;
    },

    setOutOfTown(game, games) {
      outOfTown = { game, games };
      notify('outOfTown');
    },

    watchData: (signal) => stream({ topics: ['data'], signal, read: () => world.snapshot, key: (snapshot) => snapshot.revision }),

    // A data commit reloads every live state as a new object, so identity would resend unchanged games.
    watchGame: (game, signal) => stream({ topics: ['live'], signal, read: () => lives.get(game), key: (live) => JSON.stringify(live) }),

    async *watchShow(operator, signal) {
      presence.set(operator, (presence.get(operator) ?? 0) + 1);
      notify('presence');
      try {
        yield* stream({
          // A cue's label and error come from its bind, which may read the live game.
          topics: ['data', 'live', 'show', 'presence', 'outOfTown'],
          signal,
          read: () =>
            viewShow({ registry, state: show, operator, operators: [...presence.keys()], revision: max(world.revision, showRevision), context: context() }),
          key: (view) => JSON.stringify(view),
        });
      } finally {
        const count = (presence.get(operator) ?? 1) - 1;
        if (count) presence.set(operator, count);
        else presence.delete(operator);
        notify('presence');
      }
    },

    watchOutput: (bus, signal) =>
      stream({
        topics: ['data', 'live', 'show', 'clock', 'outOfTown'],
        signal,
        read: () =>
          project({
            registry,
            bus: bus.kind === 'program' ? show.program : bus.kind === 'always' ? alwaysBus(registry, bus.graphic) : previewOf(show, bus.operator),
            ref: bus,
            revision: max(world.revision, showRevision, liveRevision),
            context: context(),
          }),
        // The revision moves on changes this bus does not show, so only what it draws and plays decides.
        key: (frame) => JSON.stringify([frame.layers, frame.streams]),
      }),

    onChange,

    status: () => ({
      revision: max(world.revision, showRevision, liveRevision),
      gameId: show.gameId,
      onAir: Object.keys(show.program).length > 0,
      operators: [...presence.keys()],
      streams: listeners.size,
    }),

    close() {
      cancelTimer?.();
      cancelTimer = null;
    },
  };
}

/**
 * A show goes only with its game, and the active game is not deletable: its show's rundown
 * is what the operators' cues resolve against.
 */
function showDeletions(state: ShowState, batch: EditBatch): string[] {
  return batch.edits.flatMap((edit) => {
    if (edit.op !== 'delete') return [];
    if (edit.kind === 'show') return [`Show ${edit.id} is deleted only with its game`];
    if (edit.kind === 'game' && edit.id === state.gameId) return [`Game ${edit.id} is active; make another game active before deleting it`];
    return [];
  });
}

/** Every string anywhere in `values`: a show's cue names a player in its params, a live game in its starters and lines. */
function heldStrings(values: readonly unknown[]): Set<string> {
  const held = new Set<string>();
  const walk = (value: unknown) => {
    if (typeof value === 'string') held.add(value);
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        held.add(key);
        walk(inner);
      }
    }
  };
  values.forEach(walk);
  return held;
}

/** Rundown cues must name a graphic and fit its params, which SQLite cannot check. */
function rundownProblems(registry: Registry, batch: EditBatch): string[] {
  return batch.edits.flatMap((edit) => {
    if (edit.op !== 'put' || edit.kind !== 'show') return [];
    return edit.value.rundown.flatMap((cue) => {
      const check = checkCue(registry, cue);
      return check.ok ? [] : [`Show ${edit.value.id}, cue ${cue.id}: ${check.error}`];
    });
  });
}
