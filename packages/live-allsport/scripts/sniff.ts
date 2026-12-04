/**
 * Prints each distinct message a port sends in the scoreboard format (`SOH <text> <2 hex> EOT`), with the time and a
 * caret under every column that changed, to map a layout by pressing keys on the console.
 *
 *   bun packages/live-allsport/scripts/sniff.ts [--port=COM1 | --port=/dev/cu.usbserial-…] [--baud=9600]
 */

import { spawnSync } from 'node:child_process';
import { createReadStream, openSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { openComPort } from '../src/windows';

const windows = process.platform === 'win32';
const { values } = parseArgs({ options: { port: { type: 'string', default: windows ? 'COM1' : undefined }, baud: { type: 'string', default: '9600' } } });
if (!values.port) throw new Error('--port is required');
const stamp = () => new Date().toLocaleTimeString('en-US', { hour12: false });
const ruler = '0123456789'.repeat(5);
console.log(`${stamp()} ${values.port} at ${values.baud} baud\n         ${ruler}`);

let pending = '';
let last = '';
function take(chunk: Buffer) {
  pending += chunk.toString('latin1');
  let end: number;
  while ((end = pending.indexOf('\u0004')) >= 0) {
    const message = pending.slice(pending.lastIndexOf('\u0001', end) + 1, end);
    pending = pending.slice(end + 1);
    if (message === last) continue;
    const marks = [...message].map((character, index) => (character !== last[index] ? '^' : ' ')).join('');
    console.log(`${stamp()} ${message.replaceAll(' ', '·')}\n         ${marks}`);
    last = message;
  }
}

if (windows) {
  const port = openComPort(values.port, Number(values.baud));
  setInterval(() => take(port.read()), 20);
} else {
  const flag = process.platform === 'darwin' ? '-f' : '-F';
  const configured = spawnSync('stty', [flag, values.port, values.baud!, 'cs8', '-cstopb', '-parenb', 'raw', '-echo', 'clocal']);
  if (configured.status !== 0) throw new Error(`stty failed: ${configured.stderr.toString().trim()}`);
  createReadStream('', { fd: openSync(values.port, 'r') }).on('data', (chunk) => take(chunk as Buffer));
}
