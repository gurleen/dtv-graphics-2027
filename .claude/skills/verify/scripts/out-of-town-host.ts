#!/usr/bin/env bun
/**
 * Stands in for ESPN and for the schools' stream hosts, for the out-of-town journey: a scoreboard of five games on the
 * seeded game's day whose scores move, and live HLS streams that ffmpeg makes (H.264 and AAC, two qualities).
 *
 *   .claude/skills/verify/scripts/out-of-town-host.ts --port=8999
 *
 * `/one/master.m3u8` and `/two/master.m3u8` play. `/page` is a web page and `/locked.m3u8` answers 403. `/stall?on=1`
 * makes every request of stream one fail until `/stall?on=0`. `/brief/<name>/master.m3u8` is stream two by a link that
 * answers for eight seconds from its first use, and a stream opened by it closes once nobody has asked for it in ten.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = Number(process.argv.find((arg) => arg.startsWith('--port='))?.slice(7) ?? 8999);
const dir = mkdtempSync(join(tmpdir(), 'dtv-hls-'));

const ffmpeg = (name: string, source: string, tone: number) =>
  Bun.spawn(
    [
      'ffmpeg', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', `${source}=size=1280x720:rate=30`, '-re', '-f', 'lavfi', '-i', `sine=frequency=${tone}:sample_rate=48000`,
      '-filter_complex', '[0:v]split[a][b];[b]scale=426:240[c]', '-map', '[c]', '-map', '1:a', '-map', '[a]', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-g', '60', '-sc_threshold', '0', '-b:v:0', '300k', '-b:v:1', '2500k', '-c:a', 'aac', '-b:a', '96k',
      '-f', 'hls', '-hls_time', '2', '-hls_list_size', '6', '-hls_flags', 'delete_segments+independent_segments', '-master_pl_name', 'master.m3u8',
      '-var_stream_map', 'v:0,a:0 v:1,a:1', '-hls_segment_filename', join(dir, `${name}_%v_%05d.ts`), join(dir, `${name}_%v.m3u8`),
    ],
    { stdout: 'inherit', stderr: 'inherit' },
  );
// The master playlist has one name, so each stream runs in a folder of its own.
const streams = (['one', 'two'] as const).map((name, index) => {
  Bun.spawnSync(['mkdir', '-p', join(dir, name)]);
  return ffmpeg(`${name}/s`, index ? 'smptehdbars' : 'testsrc2', index ? 880 : 440);
});

const team = (homeAway: string, id: string, name: string, abbreviation: string, color: string, score: number) => ({
  homeAway, score: String(score), records: [{ type: 'total', summary: '9-4' }], team: { id, shortDisplayName: name, abbreviation, color },
});
const started = Date.now();
let stalled = false;
/** When each brief link was first used, and when each of their sessions was last asked for. */
const used = new Map<string, number>();
const sessions = new Map<string, number>();
let asked = 0;

function scoreboard() {
  const points = Math.floor((Date.now() - started) / 10_000);
  const game = (id: string, type: object, away: object, home: object, time = '19:00') => ({
    id, date: `2026-11-08T${time}Z`, competitions: [{ timeValid: true, competitors: [away, home], status: { period: 2, displayClock: '4:12', type } }],
  });
  const live = { name: 'STATUS_IN_PROGRESS', state: 'in', completed: false };
  return {
    events: [
      game('401', live, team('away', '2097', 'Campbell', 'CAMP', 'f58025', 61 + points), team('home', '2729', 'William & Mary', 'W&M', '103217', 58)),
      game('402', live, team('away', '2275', 'Hofstra', 'HOF', '00337c', 52), team('home', '111', 'Northeastern', 'NE', 'cc0001', 57 + points)),
      game('403', { name: 'STATUS_HALFTIME', state: 'in', completed: false }, team('away', '2261', 'Hampton', 'HAMP', '0067ac', 24), team('home', '2448', 'N.C. A&T', 'NCAT', '0505aa', 30), '20:00'),
      game('404', { name: 'STATUS_FINAL', state: 'post', completed: true }, team('away', '119', 'Towson', 'TOW', 'ffc229', 70), team('home', '2619', 'Stony Brook', 'STBK', '990000', 64), '20:00'),
      game('405', { name: 'STATUS_SCHEDULED', state: 'pre', completed: false }, team('away', '2405', 'Monmouth', 'MONM', '051844', 0), team('home', '350', 'UNC Wilmington', 'UNCW', '1d2f68', 0), '23:00'),
    ],
  };
}

const server = Bun.serve({
  port,
  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname.endsWith('/scoreboard')) {
      // As ESPN does to Bun's own name.
      if (/^Bun\b/.test(request.headers.get('user-agent') ?? '')) return new Response('Access Denied', { status: 403 });
      asked++;
      return Response.json(scoreboard());
    }
    if (pathname === '/asked') return new Response(String(asked));
    if (pathname === '/stall') {
      stalled = searchParams.get('on') === '1';
      return new Response(String(stalled));
    }
    if (pathname === '/page') return new Response('<!doctype html><title>Watch live</title>', { headers: { 'content-type': 'text/html' } });
    if (pathname === '/locked.m3u8') return new Response('Forbidden', { status: 403 });
    if (stalled && pathname.startsWith('/one/')) return new Response('Gone', { status: 503 });
    if (pathname.startsWith('/brief/')) {
      const name = pathname.split('/').at(-1)!;
      const source = Bun.file(join(dir, 'two', name));
      if (name === 'master.m3u8') {
        if (!used.has(pathname)) used.set(pathname, Date.now());
        if (Date.now() - used.get(pathname)! > 8000) return new Response('Expired', { status: 403 });
        const session = crypto.randomUUID();
        sessions.set(session, Date.now());
        return new Response((await source.text()).replace(/^.+\.m3u8$/gm, `$&?session=${session}`), { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      const session = searchParams.get('session');
      if (session !== null) {
        if (Date.now() - (sessions.get(session) ?? 0) > 10_000) return new Response('Session closed', { status: 403 });
        sessions.set(session, Date.now());
      }
      return new Response(source, { headers: { 'content-type': name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t' } });
    }
    const file = Bun.file(join(dir, pathname));
    return (await file.exists()) ? new Response(file, { headers: { 'content-type': pathname.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t' } }) : new Response('Not found', { status: 404 });
  },
});
console.log(`out-of-town host on http://localhost:${server.port}`);

const stop = () => {
  for (const stream of streams) stream.kill();
  rmSync(dir, { recursive: true, force: true });
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
