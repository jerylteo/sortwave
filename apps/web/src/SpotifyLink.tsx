import type { ReactNode } from 'react';
import { DEMO } from './db.ts';

/** Opens a song or playlist in Spotify. Only text in the demo, whose songs do not exist there. */
export function SpotifyLink({ kind, id, children }: { kind: 'track' | 'playlist'; id: string; children: ReactNode }) {
  return DEMO ? <b>{children}</b> : <a href={`https://open.spotify.com/${kind}/${id}`} target="_blank" rel="noreferrer">{children}</a>;
}
