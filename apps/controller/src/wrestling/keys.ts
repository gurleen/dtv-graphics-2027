/**
 * The wrestling console's key map, as one table: `releaseFor` reads it and the call buttons
 * print their keys from it. A key names the move for the oldest held change, and only a move
 * that scores that change's points. Space lets it go with no call. Keys take no modifier, so
 * Shift+Backspace (Clear All) and the browser's shortcuts pass through, and they do nothing
 * while focus is in a text field, a dialog or an open list.
 */

import { wrestling } from '@dtv/domain';
import { useEffect, useRef } from 'react';
import { ignored } from '../show/keys';

export interface CallKey {
  readonly code: string;
  readonly label: string;
  /** Null for no call. */
  readonly call: wrestling.Call | null;
}

export const CALL_KEYS: readonly CallKey[] = [
  { code: 'KeyT', label: 'T', call: 'takedown' },
  { code: 'KeyE', label: 'E', call: 'escape' },
  { code: 'KeyR', label: 'R', call: 'reversal' },
  { code: 'KeyN', label: 'N', call: 'nearFall' },
  { code: 'KeyP', label: 'P', call: 'penalty' },
  { code: 'KeyS', label: 'S', call: 'stalling' },
  { code: 'KeyM', label: 'M', call: 'ridingTime' },
  { code: 'Space', label: 'Space', call: null },
];

export const keyOfCall = (call: wrestling.Call | null): string => CALL_KEYS.find((key) => key.call === call)!.label;

/** The release a key sends for the oldest held change, or null when the key means nothing for it. */
export function releaseFor(code: string, oldest: wrestling.Held | undefined): wrestling.WrestlingCommand | null {
  const key = CALL_KEYS.find((each) => each.code === code);
  if (!oldest || !key) return null;
  if (key.call !== null && !wrestling.callsFor(oldest.points).includes(key.call)) return null;
  return { type: 'release', side: oldest.side, at: oldest.at, call: key.call };
}

/** Sends the release for each mapped key while a change is held. A key that means nothing now is left to the page. */
export function useCallKeys(oldest: wrestling.Held | undefined, send: (command: wrestling.WrestlingCommand) => void) {
  const latest = useRef({ oldest, send });
  latest.current = { oldest, send };
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || ignored(event.target)) return;
      const command = releaseFor(event.code, latest.current.oldest);
      if (!command) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) latest.current.send(command);
    };
    window.addEventListener('keydown', down, { capture: true });
    return () => window.removeEventListener('keydown', down, { capture: true });
  }, []);
}
