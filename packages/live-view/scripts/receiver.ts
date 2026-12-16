/**
 * A stand-in for the live page's push endpoint: the same token check, validation and answers, and one summary line per push.
 * `Snapshot` copies the receiver's own zod schema (contract version 1), which lives in the live page's repo.
 *
 *   LIVE_PUSH_TOKEN=dev bun packages/live-view/scripts/receiver.ts [--port=8997]
 */

import { z } from 'zod';

const count = z.number().int().nonnegative();
const rank = z.number().int().min(1).nullable();
const sides = <T extends z.ZodType>(item: T) => z.object({ away: item, home: item });
const Side = z.enum(['away', 'home']);
const WinLoss = z.object({ wins: count, losses: count }).nullable();

const Clock = z.discriminatedUnion('running', [
  z.object({ running: z.literal(false), remainingMs: count }),
  z.object({ running: z.literal(true), remainingMs: count, since: z.number() }),
]);

const StatLine = z.object({
  min: count, pts: count, fgm: count, fga: count, tpm: count, tpa: count, ftm: count, fta: count,
  reb: count, ast: count, stl: count, blk: count, to: count, pf: count, oreb: count.optional(), dreb: count.optional(),
});

const Player = z.object({
  id: z.string(),
  espnId: z.string().nullable(),
  firstName: z.string(),
  lastName: z.string().min(1),
  jersey: z.string(),
  position: z.string(),
  classYear: z.enum(['FR', 'SO', 'JR', 'SR', 'GR']).nullable(),
  redshirt: z.boolean(),
  hometown: z.string().nullable(),
  headshot: z.string().nullable(),
});

const Team = z.object({
  id: z.string(),
  espnId: z.string().nullable(),
  name: z.string().min(1),
  shortName: z.string(),
  mascot: z.string(),
  abbreviation: z.string().min(1),
  primaryColor: z.string().nullable(),
  secondaryColor: z.string().nullable(),
  logo: z.string().nullable(),
  overall: WinLoss,
  conference: WinLoss,
  conferenceName: z.string().nullable(),
  streak: z.string().nullable(),
  conferenceRank: rank,
  nationalRank: rank,
  players: z.array(Player),
});

export const Snapshot = z.object({
  version: z.literal(1),
  sentAt: z.number(),
  game: z.object({
    id: z.string(),
    program: z.enum(['mbb', 'wbb']),
    season: z.string().regex(/^\d{4}-\d{2}$/),
    startsAt: z.string().nullable(),
    title: z.string().nullable(),
    conferenceGame: z.boolean(),
    venue: z.object({ name: z.string(), city: z.string(), state: z.string() }).nullable(),
    espnId: z.string().nullable(),
  }),
  teams: sides(Team),
  live: z.object({
    phase: z.enum(['pregame', 'start', 'live', 'end', 'halftime', 'final']),
    period: z.number().int().min(1),
    clock: Clock,
    shotClock: Clock.nullable(),
    score: sides(count),
    timeouts: sides(count).nullable(),
    bonus: sides(z.boolean()).nullable(),
    possession: Side.nullable(),
    starters: sides(z.array(z.string())),
    team: sides(StatLine),
    players: z.record(z.string(), StatLine),
    shots: z.array(z.object({ period: z.number().int().min(1), remainingMs: count, side: Side, value: z.union([z.literal(1), z.literal(2), z.literal(3)]), made: z.boolean() })),
  }),
  plays: z.array(
    z.object({
      period: count, time: z.string(), side: Side.nullable(), team: z.string(), uni: z.string(),
      name: z.string(), action: z.string(), type: z.string(), score: sides(count).nullable(),
    }),
  ),
  linescores: sides(z.array(count)).nullish(),
});
export type Snapshot = z.infer<typeof Snapshot>;

const MAX_ISSUES = 20;

/** `port` 0 takes any free one. `accepted` sees each valid snapshot. */
export function serveReceiver(options: { readonly port: number; readonly token: string; readonly accepted: (snapshot: Snapshot) => void; readonly log?: (line: string) => void }) {
  const log = options.log ?? (() => {});
  return Bun.serve({
    port: options.port,
    routes: {
      '/api/push': {
        async POST(request) {
          if (request.headers.get('authorization') !== `Bearer ${options.token}`) {
            log('401');
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
          }
          const text = await request.text();
          const parsed = Snapshot.safeParse(JSON.parse(text));
          if (!parsed.success) {
            const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
            log(`400 ${issues.length} issues, first ${issues[0]}`);
            return Response.json({ error: 'Snapshot failed validation', issues: issues.slice(0, MAX_ISSUES), total: issues.length }, { status: 400 });
          }
          const { game, live, plays, teams } = parsed.data;
          options.accepted(parsed.data);
          log(
            `200 ${game.id} ${live.phase} P${live.period} ${live.score.away}-${live.score.home}, clock ${live.clock.running ? 'running' : 'stopped'}, ` +
              `${Object.keys(live.players).length}/${teams.away.players.length + teams.home.players.length} players with a line, ${plays.length} plays, ${Math.round(text.length / 1024)} KB`,
          );
          return Response.json({ id: game.id, receivedAt: Date.now() });
        },
      },
    },
  });
}

if (import.meta.main) {
  const token = process.env.LIVE_PUSH_TOKEN;
  if (!token) {
    console.error('LIVE_PUSH_TOKEN must be set to the token the feed will send');
    process.exit(2);
  }
  const port = Number(process.argv.find((arg) => arg.startsWith('--port='))?.slice(7) ?? 8997);
  const server = serveReceiver({ port, token, accepted: () => {}, log: (line) => console.log(`[${new Date().toLocaleTimeString()}] ${line}`) });
  console.log(`LIVE_PUSH_URL=http://localhost:${server.port}/api/push`);
}
