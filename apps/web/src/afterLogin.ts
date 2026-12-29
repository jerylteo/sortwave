import type { NewPlaylist } from './writes.ts';

/** A change that the user asked for before Spotify gave permission. */
export type AfterLogin =
  | { kind: 'rename'; playlistId: string; name: string }
  | { kind: 'remove'; playlistId: string }
  /** Creates playlists and adds to existing ones. */
  | { kind: 'split'; create: NewPlaylist[]; update: { playlistId: string; trackIds: string[] }[] }
  /** Creates the playlists that are already stored. */
  | { kind: 'resume' };

// Logging out clears every key with this prefix.
const KEY = 'sortwave:after-login';

export const saveAfterLogin = (change: AfterLogin) => sessionStorage.setItem(KEY, JSON.stringify(change));

/** Gives the change once, so that a reload does not repeat it. */
export function takeAfterLogin(): AfterLogin | null {
  const saved = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return saved ? JSON.parse(saved) : null;
}
