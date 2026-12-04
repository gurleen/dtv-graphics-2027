# @dtv/live-allsport

Reads a Daktronics AllSport 5000 console's serial output, RTD or the whole-board `cg` output, and writes its clock, period and
score into a basketball or wrestling game on the running show server, through `game.apply`. Basketball also gets the shot clock and possession; wrestling gets
riding time. The game's sport picks the decoder and the commands, once, at start. It is a
separate process that imports only `@dtv/api` and `@dtv/domain`, and it needs no native serial module.

## Run it

```
bun run live:allsport --port=<path> --game=<GameId> [--score=true|false] [--format=rtd|cg] [--baud=<rate>] [--server=ws://localhost:8975/rpc] [--source=allsport]
```

`--port` is the console's serial device: `/dev/cu.usbserial-1410` on macOS, `/dev/ttyUSB0` on Linux, `COM1` on
Windows. `--game` is a
game id from the data page, such as `2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb`. The tool stops with a
message if the game is not in the server's data or is neither basketball nor wrestling. Bad arguments print the usage and exit 2.
`--score=false` leaves the score, and possession in basketball, with the operator. Timeouts and bonus are never written: StatCrew works
them out from its play by play.

`--format` defaults to `cg` on every platform, since that is what our console sends, and `--baud` follows it: 9600 for
`cg`, 19200 for `rtd`. A wrestling game reads `cg` only: with `--format=rtd` the tool prints why and exits 2.

The port opens 8N1 through `stty` on macOS and Linux. On Windows `src/windows.ts` opens the COM port
through kernel32 with `bun:ffi`: it sets the same 8N1 with `SetCommState`, makes reads return at once with
`SetCommTimeouts`, and polls every 20 ms. A COM port another program holds fails with `the port is in use by another
program`. If the device is missing or a read fails, the tool logs it once and retries every second, keeping what the
console last showed.

On Windows the server lists the COM ports in `HKLM\HARDWARE\DEVICEMAP\SERIALCOMM`, leaving out Bluetooth links, and
refuses a port not in that list: every `COMn` name passes an existence check there.

## What it reads: `cg`

The output a console wired for a CG sends at 9600 baud, and the one this console uses: the whole board once a second
as `SOH <34 characters> <2 hex checksum> EOT`, with no header. The checksum is the sum of the 34 characters, modulo
256, as two uppercase hex digits. The layout, zero-based, follows `AllSportData.cs` in
[gurleen/LiveStatsManager](https://github.com/gurleen/LiveStatsManager) and a capture of the console:

| Characters | Field | Written as |
|---|---|---|
| 0-6 | Game clock, `mm:ss` or `ss.t` | `clockSet`, with `phase live` when the clock starts |
| 7 | `s` while the game clock is stopped | the clock's running state |
| 8-9 | Shot clock | `shotClock`, `null` when blank |
| 12-14, 15-17 | Home score, Guest score | `score` |
| 28 | Period | `period` |

It has no possession, so that stays with whoever sets it. Character 21 changes during play and
is not mapped. The console marks a stopped game clock but not a stopped shot clock, so the shot clock counts as running
while the game clock runs and the shot clock has ticked down within the last 1.5 s; one that holds a value, such as a
shot clock that is not in use, is written once, stopped.

To map a field, `bun packages/live-allsport/scripts/sniff.ts --port=COM1` prints each new message with a caret under
every character that changed, while you press keys on the console. Stop the feed first: a COM port has one reader.

## Wrestling in `cg`

A console on a wrestling code sends the same framing with a 47-character text. No public source documents it: it was
mapped from a key-press capture of our console on 2026-12-04, and `src/wrestling-cg.ts` reads it.

| Characters | Field | Written as |
|---|---|---|
| 0-6, 7 | Main clock, `s` while stopped | `clockSet` |
| 8-9, 10-11 | Team (dual) score, Home then Guest | not written: the dual score comes from the bout results |
| 12-13, 14-15 | Match (bout) score, Home then Guest | `score`, with `--score=true` |
| 16 | Period | `period` |
| 17-24 | Net advantage (riding) time, `m:ss` | `top` and `riding` |
| 25, 26 | `<` while Home holds the net advantage, `>` while Guest does | `top` and `riding` |
| 27-46 | Four `m:ss` timers resting at 5:00, 5:00, 1:30, 1:30: blood and injury time, unconfirmed | not written: the CG output likely does not send them live |

The tool writes into the bout on the mat, so an operator puts a bout there (`current`) before the console runs. With no
bout on the mat the server ignores the score, `top` and `riding`.

The clock follows basketball's rule: one `clockSet` at each start, stop or jump, and the server runs it between writes. Phase
is the operator's in wrestling, so the tool never writes it. Starting the clock does start the bout.

**Period.** The console's 1, 2 and 3 are periods 1, 2 and 3. The tool reads 4 as sudden victory, 5 as the first tiebreaker
and 6 as the second, and writes nothing for any other number. Only 1 to 3 are confirmed. How the console numbers
overtime is a guess until someone presses its keys through one.

**Riding time.** The console keeps one net advantage clock, not one per wrestler: it counts up while the leader is on top and down while
the other wrestler is, and the leader's mark stays on at 0:00 until the other side gains. The board reads who is on top
from that direction, and holds it for 1.5 s after the clock stops moving. The server banks riding time per wrestler from `top` and the bout clock, as
`wrestling.ridingAt` reads it, so the tool writes `top` when it changes and lets the server run the total. It keeps a copy of that
arithmetic, the net of home over away as of the last write, and writes `riding` only when the copy has drifted from the display
by more than a second (the display shows whole seconds) and 50 ms, or on any difference while the clock is stopped. A batch
writes `top` before `riding`. The console sends the clock and the advantage time in alternate frames about half a second apart,
and the display lags the true value by up to a second, so the server's total sits within about a second and a half of
the console's, and a bout with a few changes of control takes a few corrections, not one per frame.

## What it reads: `rtd`

Packets are `SYN ... SOH <header> STX <text> EOT <checksum> ETB`. The header `004210` and a zero-based index place
the text in a 1024-character buffer. The checksum is 0x04 plus every byte after SYN up to EOT, modulo 256, as two
uppercase hex digits. A packet with another header or a wrong checksum is dropped, and the tool logs how many every
10 seconds. The console sends only changes and does not send its state when you connect, so a field it has not sent
is unknown and nothing is written for it. Guest is `away`.

| Field | Written as |
|---|---|
| Main clock, tenths clock, zero and stopped marks | `clockSet`, with `phase live` when the clock starts |
| Shot clock | `shotClock`, `null` when the console blanks it |
| Period | `period` |
| Score, possession | `score`, `possession` |

Timeouts, bonus, team fouls and names are in the field table but not written: timeouts and bonus are StatCrew's, and
the API has no place for fouls or names.

The server runs a clock by itself, so the tool does not write every tick. It writes the clock when it starts or
stops, and when the console differs from the server's projection by more than the display shows: a second when the
console sends minutes and seconds, 0.15 s with tenths. The shot clock works the same way, following the game clock.
Everything else is absolute and is skipped when it matches the last write.

## Authority

On start the tool sends `authority` commands as source `operator` that give `clock`, and `score` unless
`--score=false`, to `--source`, and logs the handover. For wrestling it also gives `riding`, always. On SIGINT, SIGTERM or a `stop` line on stdin (how the server stops it, since Windows cannot send a child SIGINT) it
hands them back. If the operator
takes a group back while the tool runs, the next push logs `the operator took <group> back` and the tool keeps
reading.

In basketball, while the tool holds `clock` the operator cannot set the phase to `halftime` or `final`, because phase belongs to
that group. The tool sets `live` itself when the clock starts. Stop the feed to set halftime or final. In wrestling phase is
always the operator's.

## Prove it

```
bun packages/live-allsport/scripts/prove.ts
bun packages/live-allsport/scripts/prove-wrestling.ts
```

Each starts a server on a scratch database at port 8995 and a pseudo-terminal that plays a console, runs the tool on it,
and reads `game.watch` back. The basketball proof has the clock start and stop, the score change and the shot clock blank.
The wrestling proof plays a console that sends a frame every half second, as the real one does: it scores, runs the bout
clock, puts home on top and then guest, passes the lead, stops, and checks the server's `wrestling.ridingAt` against the
console's true advantage at each step, then that authority returns to the operator. Both need `python3` and exit non-zero on any failure.

`scripts/console.ts` is the pretend basketball console on its own: it prints a device path, then sends each stdin line, a
JSON object of field values such as `{"clockMain":"10:00","scoreHome":"12"}`, as packets.
