/**
 * The /renderer page for OBS: a transparent 1920 x 1080 page that draws program. Every
 * output frame is complete, so a reload rebuilds what is on air from the first frame.
 *
 *   /renderer                               program
 *   /renderer?bus=preview&operator=alex     alex's preview
 *   /renderer/out-of-town                   the Out of Town full screen, always up and its streams always playing,
 *                                           whatever program does: an OBS source of its own
 */

import { connect, watch } from '@dtv/api';
import { GRAPHICS } from '@dtv/graphics';
import { createRenderer } from '@dtv/renderer';

const query = new URLSearchParams(location.search);
const operator = query.get('operator');
const bus = location.pathname.endsWith('/out-of-town')
  ? ({ kind: 'always', graphic: 'basketball-v2/out-of-town-board' } as const)
  : query.get('bus') === 'preview' && operator
    ? ({ kind: 'preview', operator } as const)
    : ({ kind: 'program' } as const);

const renderer = createRenderer({
  host: document.getElementById('program')!,
  registry: GRAPHICS,
  rivUrl: (scene) => `/riv/${scene.file.replace(/\.rml$/, '.riv')}`,
  blankImage: '/assets/images/blank.png',
  // Program's streams start when the full screen airs: the page of its own is the one that keeps them running.
  streams: bus.kind === 'always' ? 'always' : bus.kind === 'program' ? 'aired' : 'shown',
});

const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
const { api } = connect({ url: `${scheme}://${location.host}/rpc`, client: bus.kind === 'program' ? 'renderer' : bus.kind === 'always' ? 'renderer-out-of-town' : `renderer-${operator}` });

void watch((signal) => api.output.watch({ bus }, { signal }), renderer.render, {
  onStatus: (status) => {
    document.body.dataset.status = status;
  },
});

// An updated server may air a graphic this page's code does not have, so the page loads the new code once nothing is drawn. An
// `always` page is never empty, and its streams stopped with the old server, so it loads at once.
let loadedFrom: string | null = null;
let outdated = false;
void watch((signal) => api.app.watch(undefined, { signal }), ({ version }) => {
  loadedFrom ??= version;
  outdated = version !== loadedFrom;
});
setInterval(() => {
  if (outdated && (bus.kind === 'always' || Object.values(renderer.layers()).every((layer) => layer.phase === 'empty'))) location.reload();
}, 500);

// A driver or the console can read each layer's phase.
Object.assign(window, { dtvRenderer: renderer });
