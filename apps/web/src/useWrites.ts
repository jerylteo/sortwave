import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { canWrite, LoginNeededError } from '@sortwave/spotify';
import { db, type Playlist, type Settings } from './db.ts';
import { goToLogin, spotify } from './spotify.ts';
import { planPlaylists, runWrites, type NewPlaylist } from './writes.ts';

export interface Writes {
  busy: boolean;
  message: string;
  error: string;
  loginNeeded: boolean;
  /** Playlists still to be created, also from an earlier visit. */
  waiting: number;
  /** Playlists created just now. */
  created: Playlist[];
  allowed: boolean;
  create: (playlists: NewPlaylist[]) => Promise<void>;
  resume: () => Promise<void>;
  discard: () => Promise<void>;
  dismiss: () => void;
}

const IDLE = { busy: false, message: '', error: '', loginNeeded: false, created: [] as Playlist[] };

export function useWrites({ clientId, scope }: Partial<Settings>): Writes {
  const [state, setState] = useState(IDLE);
  const waiting = useLiveQuery(() => db.writeJobs.count(), []) ?? 0;
  const allowed = canWrite(scope);

  async function resume() {
    if (!allowed) return goToLogin(clientId!, { write: true });
    await navigator.locks.request('sortwave-write', { ifAvailable: true }, async lock => {
      if (!lock) return setState({ ...IDLE, error: 'Another Sortwave tab is creating playlists.' });
      setState({ ...IDLE, busy: true, message: 'Waiting for the refresh to finish' });
      try {
        // A refresh that runs at the same time could drop the new playlists again.
        const created = await navigator.locks.request('sortwave-sync', () =>
          runWrites(spotify, message => setState({ ...IDLE, busy: true, message })));
        setState({ ...IDLE, created });
      } catch (e) {
        const error = e instanceof TypeError ? 'The connection to Spotify was lost.' : e instanceof Error ? e.message : String(e);
        setState({ ...IDLE, error, loginNeeded: e instanceof LoginNeededError });
      }
    });
  }

  return {
    ...state, waiting, allowed, resume,
    async create(playlists) {
      await planPlaylists(playlists);
      await resume();
    },
    async discard() {
      await db.writeJobs.clear();
      setState(IDLE);
    },
    dismiss: () => setState(IDLE),
  };
}
