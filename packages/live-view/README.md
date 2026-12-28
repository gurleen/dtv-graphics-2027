# @dtv/live-view

Pushes one basketball game from the running show server to the crew's live page, a password-protected site that runs as a
Cloudflare Worker in its own repo. It is a separate process that imports only `@dtv/api` and `@dtv/domain`. It only reads
from the show server: it never calls `game.apply` or `data.apply` and never takes a field group, so it runs beside the
other feeds.

## Run it

Start and stop it from the **Live view** tab of the controller's Tools page, or by hand:

```
bun run live:view --game=<GameId> [--server=ws://localhost:8975/rpc]
```

| Environment | Holds |
|---|---|
| `LIVE_PUSH_URL` | The page's push endpoint, `https://cbb-live.gurleens1628.workers.dev/api/push` in production |
| `LIVE_PUSH_TOKEN` | The bearer token the page expects |

The Live view tab saves both on the server, in `live-view.json` beside the database, and the server hands them to the feed.
Until something is saved there, the server's own environment serves. To run the feed by hand, set them in the environment; Bun
also reads a `.env` file at the repo root, which git ignores. The token never goes on the command line or in the log.

Without either variable the tool exits 1 and the Tools page refuses to start it. It also exits 1 when the game is not in
the server's data or is not basketball. Bad arguments print the usage and exit 2.

The page shows the crew the game that was pushed last, so run one at a time.

## What it sends

Each push is one whole `LiveSnapshot` (`src/snapshot.ts`, contract version 1), so a resend changes nothing. `buildSnapshot`
makes it from three streams:

| Part | From |
|---|---|
| `game`, `teams` and their rosters | `data.watch` |
| `live` | `game.watch`, clocks as the server holds them |
| `plays` | `tools.statcrew.watch`, when that feed last ran for this game; otherwise none, and the page uses `live.shots` |

- `sentAt` is this process's time at the send. The page shifts running clocks by it, so run the tool on the same PC as the
  show server. That PC's clock need not be right.
- A team joins the page's season data by its school's ESPN id. A school without one is logged once.
- A headshot or logo goes only as an absolute `http(s)` URL. The page cannot load a path the show server serves, and falls
  back to ESPN's headshot.
- A stat line or starter whose player was deleted from the roster is left out, since the page has no player to show.

## When it sends

It pushes on every change to this game, at most once every 500 ms and one at a time, always with the latest state. With no
change it pushes every 12 s, because the page warns after 45 s of silence. A push that fails, or gets no answer within 10 s,
is tried again every 2 s.

While the show server is unreachable it sends nothing, heartbeats included: its state is stale, and the page's warning is
then true. It pushes again as soon as the server is back.

## Log

One line each for the start (with the host it pushes to), the first push that lands, a failure with its status, and a
recovery. A refused snapshot (`400`) lists each of the page's issues once. Pushes that land are not logged.

SIGINT, SIGTERM or a `stop` line on stdin (how the server stops it) ends it. The page keeps the last
state it got. The server also passes `--supervised`, which ends the tool when its stdin closes: a feed that outlived a crashed
server would go on pushing where no Stop could reach it.

## Test without the live page

Never develop against production: the last game pushed is the one the whole crew sees. `scripts/receiver.ts` stands in for
it, with the same token check, validation and answers, and logs a line per push:

```
LIVE_PUSH_TOKEN=dev bun packages/live-view/scripts/receiver.ts
LIVE_PUSH_TOKEN=dev LIVE_PUSH_URL=http://localhost:8997/api/push bun run start
```

Its `Snapshot` is a copy of the page's zod schema. `src/snapshot.test.ts` checks every snapshot it builds against it.

```
bun packages/live-view/scripts/prove.ts
```

Starts a server on a scratch database at port 8995 and a receiver, runs the feed under the server, and checks the running
clock, a burst of scores, StatCrew's plays, a heartbeat, a receiver that goes away and comes back, Stop, a server
that shuts down, one that is killed, a feed run by hand across a server restart, and a missing token. It exits non-zero on any failure.

To take a game off the page:

```
printf 'Authorization: Bearer %s' "$LIVE_PUSH_TOKEN" | curl -X DELETE -H @- \
  "https://cbb-live.gurleens1628.workers.dev/api/push/games/<the game id, URL-encoded>"
```
