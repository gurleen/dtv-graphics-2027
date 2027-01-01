/**
 * The whole API: twenty-eight procedures. Every caller depends on this package and never on the
 * server, so no client's typecheck pulls in SQLite. Inputs are validated with the domain's
 * zod schemas; outputs are the server's own values, typed and not re-validated.
 *
 * Every `watch` streams complete values, newest only, so a client that reconnects has
 * caught up as soon as its first value arrives.
 */

import {
  EditBatch, type EntityKind, type EpochMs, EspnGameId, GameApplyInput, GameId, type GameLive, type OutOfTownGame, ProgramCode, type Revision, type RosterError, type RosterPlan, type SdvLoadReport,
  SeasonId, type Side, type Sides, type Sport, TeamId, type WorldSnapshot,
} from '@dtv/domain';
import { BusRef, CommandId, type OutputFrame, OperatorId, ShowCommand, type ShowView } from '@dtv/playout';
import { eventIterator, oc, type } from '@orpc/contract';
import { z } from 'zod';

const detail = z.object({ detail: z.string() });

/** The sports each feed tool can drive a game of: the server refuses any other, and a tool's form lists only these. */
export const FEED_SPORTS = {
  statcrew: ['basketball'],
  allsport: ['basketball', 'wrestling'],
  liveview: ['basketball'],
} as const satisfies Record<string, readonly Sport[]>;

/** What every feed process the server supervises reports. `exited` is a process that ended on its own (a crash, bad arguments); `exitCode` says how. */
export interface FeedStatus {
  readonly state: 'stopped' | 'running' | 'exited';
  /** Epoch ms the running or last run began. */
  readonly startedAt: number | null;
  readonly exitCode: number | null;
  /** The last 200 stdout and stderr lines of the current or last run, newest last. */
  readonly log: readonly string[];
}

/**
 * A feed's status and what it was last started with, kept after a stop so a form prefills after a reload. `events` is the
 * newest list the tool reported on a `FEED_EVENTS` line, empty until it reports one and for a tool that reports none.
 */
export type Feed<Input, Event = never> = FeedStatus & { readonly events: readonly Event[] } & { readonly [Key in keyof Input]: Input[Key] | null };

/** A stdout line that starts with this carries a feed's whole event list as JSON, and replaces the last one instead of joining the log. */
export const FEED_EVENTS = '@events ';

/** One play in a StatCrew file's play by play, as the file has it. `score` is on scoring plays only. */
export interface StatcrewPlay {
  readonly period: number;
  /** The game clock at the play, such as `19:40`. */
  readonly time: string;
  readonly side: Side | null;
  /** The team's StatCrew id, such as `DREX`. */
  readonly team: string;
  /** Jersey, or `TM` for a team play. */
  readonly uni: string;
  readonly name: string;
  /** StatCrew's tokens, such as `GOOD` and `3PTR`. */
  readonly action: string;
  readonly type: string;
  readonly score: Sides<number> | null;
}

export type StatcrewFeed = Feed<{ file: string; game: GameId }, StatcrewPlay>;

export type AllsportFeed = Feed<{ port: string; game: GameId; score: boolean }>;

export type LiveviewFeed = Feed<{ game: GameId }>;

/** Where the live view feed pushes. The key itself is never sent to a client. */
export interface LiveTarget {
  readonly url: string | null;
  readonly hasKey: boolean;
  /** False while it comes from the server's environment. */
  readonly saved: boolean;
}

/**
 * The installed app and its updates. Nothing here happens by itself: each step is an operator's click. A new version is
 * downloaded while the show runs and installed when nothing is on program and no feed runs.
 */
export interface AppStatus {
  /** Null when the server runs from a checkout, which none of this applies to. */
  readonly version: string | null;
  /** The folder of the database, its backups, `dtv.env` and the log. */
  readonly data: string | null;
  readonly task: 'checking' | 'downloading' | 'installing' | 'pulling' | 'replacing' | null;
  /** 0 to 100 while downloading an update or pulling the database. */
  readonly progress: number | null;
  /** The newer version the last check found. */
  readonly available: string | null;
  /** Whether `available` is downloaded and can be installed. */
  readonly downloaded: boolean;
  /** Epoch ms of the last check that got an answer. */
  readonly checkedAt: number | null;
  /** The version `goBack` installs: the one that ran before this. */
  readonly previous: string | null;
  /** What went wrong with the last start or step, for the operator. */
  readonly notice: string | null;
  /** Epoch ms when `pullDatabase` last replaced the database since the app started. A page loaded before it shows data that is gone. */
  readonly pulledAt: number | null;
  /** What must stop before `install`, `goBack` or `pullDatabase`, such as `StatCrew is running`. */
  readonly busy: readonly string[];
}

/** The other games of the active game's conference that day, as the Out of Town page sets them up. */
export interface OutOfTownBoard {
  /** The active game they go with, and its day in New York. */
  readonly game: GameId | null;
  readonly day: string | null;
  /** In the order they start. `link` is the HLS link as it was given; `video.url` is where this server relays it. */
  readonly games: readonly (OutOfTownGame & { readonly link: string | null })[];
  /** When ESPN last answered. */
  readonly checkedAt: EpochMs | null;
  /** Why there are no games, or why the scores are not fresh. */
  readonly problem: string | null;
}

/** Why an app step is refused. */
const appRefusals = {
  UNAVAILABLE: { message: 'This cannot be done now', data: detail },
};

/** Why a data commit is refused. */
const refusals = {
  CONFLICT: { message: 'A row changed after your basis revision', data: detail },
  INVALID_REFERENCE: { message: 'An edit points at a row that does not exist', data: detail },
  DUPLICATE: { message: 'An edit repeats a natural key', data: detail },
  INCONSISTENT: { message: 'The edits break a rule that spans rows', data: detail },
};

export const contract = {
  data: {
    watch: oc.output(eventIterator(type<WorldSnapshot>())),
    /** `skipped` names the locked fields an import left alone. */
    apply: oc
      .input(EditBatch)
      .output(type<{ revision: Revision; skipped: readonly { kind: EntityKind; id: string; fields: readonly string[] }[] }>())
      .errors(refusals),
    /** Parses a roster CSV and plans it against the team-season. Writes nothing; commit `plan.edits` with `apply`. */
    planRoster: oc
      .input(z.object({ team: TeamId, season: SeasonId, csv: z.string().min(1), prune: z.boolean().default(false) }))
      .output(type<{ ok: true; plan: RosterPlan } | { ok: false; errors: readonly RosterError[] }>()),
    /** Downloads the program-season's sportsdataverse files and commits what they change as one import batch. A second load writes nothing. */
    load: oc
      .input(z.object({ program: ProgramCode, season: SeasonId }))
      .output(type<SdvLoadReport>())
      .errors({ ...refusals, UNAVAILABLE: { message: 'A sportsdataverse file could not be downloaded or read', data: detail } }),
  },
  game: {
    watch: oc.input(z.object({ game: GameId })).output(eventIterator(type<GameLive>())),
    /** Absolute values, so a resend changes nothing. */
    apply: oc
      .input(GameApplyInput)
      .output(type<{ revision: Revision; live: GameLive }>())
      .errors({
        NOT_AUTHORITY: { message: 'Another source writes this field group', data: z.object({ group: z.string() }) },
        NOT_IN_GAME: { message: 'A command names a player who is not on that team in this game', data: z.object({ player: z.string() }) },
        NO_GAME: { message: 'No such game, or not that sport' },
      }),
  },
  show: {
    watch: oc.input(z.object({ operator: OperatorId })).output(eventIterator(type<ShowView>())),
    /** A repeated `id` answers with the first result instead of applying the command again. */
    command: oc
      .input(z.object({ id: CommandId, command: ShowCommand }))
      .output(type<{ revision: Revision; changed: boolean }>())
      .errors({ REJECTED: { message: 'The command cannot apply', data: z.object({ reason: z.string() }) } }),
  },
  tools: {
    statcrew: {
      watch: oc.output(eventIterator(type<StatcrewFeed>())),
      /** Idempotent: the same file and game while running changes nothing; other values restart the feed. */
      start: oc
        .input(z.object({ file: z.string().min(1), game: GameId }))
        .output(type<StatcrewFeed>())
        .errors({
          NO_GAME: { message: 'No such basketball game' },
          NO_FILE: { message: 'No file at that path on the server' },
        }),
      /** Interrupts the feed so it hands back stats if it still holds them, then waits for it to end. Idempotent. */
      stop: oc.output(type<StatcrewFeed>()),
    },
    allsport: {
      watch: oc.output(eventIterator(type<AllsportFeed>())),
      /** Idempotent: the same port, game and score while running changes nothing; other values restart the feed. `score` false leaves score and possession to someone else. Timeouts and bonus are never AllSport's. */
      start: oc
        .input(z.object({ port: z.string().min(1), game: GameId, score: z.boolean().default(true) }))
        .output(type<AllsportFeed>())
        .errors({
          NO_GAME: { message: 'No such basketball game' },
          NO_PORT: { message: 'No device at that path on the server' },
        }),
      /** Interrupts the feed so it hands back whichever of the clock and score it still holds, then waits for it to end. Idempotent. */
      stop: oc.output(type<AllsportFeed>()),
      /** The serial devices on the server that could be a console: `/dev/cu.*` on macOS, `/dev/ttyUSB*` and `/dev/ttyACM*` on Linux, the registry's non-Bluetooth COM ports on Windows. */
      ports: oc.output(type<readonly string[]>()),
    },
    liveview: {
      watch: oc.output(eventIterator(type<LiveviewFeed>())),
      /** Idempotent: the same game while running changes nothing; another game restarts the feed. */
      start: oc
        .input(z.object({ game: GameId }))
        .output(type<LiveviewFeed>())
        .errors({
          NO_GAME: { message: 'No such basketball game' },
          NOT_CONFIGURED: { message: "Save the live page's URL and key first" },
        }),
      /** Stops pushing and waits for the feed to end. The live page keeps the last state it got. Idempotent. */
      stop: oc.output(type<LiveviewFeed>()),
      target: oc.output(type<LiveTarget>()),
      /** Saves where to push on the server's disk, and restarts a running feed on it. A blank `key` keeps the one in use, for the same site only. */
      setTarget: oc
        .input(z.object({ url: z.string(), key: z.string() }))
        .output(type<LiveTarget>())
        .errors({ INVALID: { message: 'The live page address cannot be used', data: detail } }),
    },
  },
  app: {
    watch: oc.output(eventIterator(type<AppStatus>())),
    /** Asks the release feed for a newer version. */
    check: oc.output(type<AppStatus>()).errors(appRefusals),
    /** Downloads the version `check` found, and keeps the running one's package so `goBack` can install it. */
    download: oc.output(type<AppStatus>()).errors(appRefusals),
    /** Answers, then stops the server and starts the downloaded version. Refused while anything in `busy` runs. */
    install: oc.output(type<AppStatus>()).errors(appRefusals),
    /** Answers, then stops the server and starts the version before this one, with its database if this one changed the schema. */
    goBack: oc.output(type<AppStatus>()).errors(appRefusals),
    /**
     * Downloads the database `bun run db:push` uploaded and answers, then restarts the server on it with nothing on air.
     * The old one is backed up, and comes back if the new one cannot be served.
     */
    pullDatabase: oc.output(type<AppStatus>()).errors(appRefusals),
    /** Answers, then stops the feeds and the server, and ends the app. */
    quit: oc.output(type<AppStatus>()).errors(appRefusals),
  },
  outOfTown: {
    watch: oc.output(eventIterator(type<OutOfTownBoard>())),
    /** The HLS link of a game's stream, or null to take it away. Its video then plays wherever the full screen graphic can show it. */
    setLink: oc
      .input(z.object({ game: EspnGameId, url: z.string().max(4000).nullable() }))
      .output(type<OutOfTownBoard>())
      .errors({ INVALID: { message: 'The link cannot be used', data: detail } }),
    /** Shows or hides a game's video. It plays on while it is hidden. */
    setShown: oc
      .input(z.object({ game: EspnGameId, shown: z.boolean() }))
      .output(type<OutOfTownBoard>())
      .errors({ INVALID: { message: 'The game has no video to show', data: detail } }),
    /** Gives a game the full screen's large box, or null to make every box even. On air the boxes move there. */
    setFeatured: oc
      .input(z.object({ game: EspnGameId.nullable() }))
      .output(type<OutOfTownBoard>())
      .errors({ INVALID: { message: 'The game cannot be featured', data: detail } }),
  },
  output: {
    watch: oc.input(z.object({ bus: BusRef })).output(eventIterator(type<OutputFrame>())),
  },
};

export type Contract = typeof contract;
