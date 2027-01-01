/** A game's stream, small and silent: whether the link works, seen before it is on air. */

import { createStream, type StreamState } from '@dtv/renderer';
import { useEffect, useRef } from 'react';

export interface ThumbnailState {
  readonly state: StreamState;
  readonly problem: string | null;
}

/** What hls.js calls its failures, as an operator would. The code after one is the HTTP status, 502 being the relay's own. */
export function problemText(problem: string | null): string | null {
  if (!problem) return null;
  const [, name = problem, code] = /^(\w+) \((\d+)\)$/.exec(problem) ?? [];
  if (name === 'manifestParsingError') return 'That link is not an HLS stream';
  if (/codec/i.test(name)) return 'The browser cannot play this stream’s video format';
  if (code === '502') return 'The stream’s host does not answer';
  if (code === '401' || code === '403') return `The stream’s host refused the link (${code}); it may have expired`;
  if (code) return `The stream’s host answered ${code}`;
  if (/TimeOut$/.test(name)) return 'The stream’s host is too slow';
  if (/^(manifest|level|frag|key)/.test(name)) return 'The stream could not be loaded';
  return /^The /.test(problem) ? problem : `The stream cannot play (${problem})`;
}

export function Thumbnail(props: { readonly url: string | null; readonly onState: (state: ThumbnailState | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const { url, onState } = props;
  useEffect(() => {
    onState(null);
    if (!url) return;
    const stream = createStream(url, { quality: 'lowest', onChange: () => onState({ state: stream.state(), problem: stream.state() === 'playing' ? null : problemText(stream.problem()) }) });
    host.current!.append(stream.element);
    return () => stream.dispose();
  }, [url, onState]);
  return (
    <div className="thumbnail" ref={host}>
      {!url && <span>No stream</span>}
    </div>
  );
}
