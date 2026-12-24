import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { canWrite, LoginNeededError } from '@sortwave/spotify';
import { remove, rename, undoRemove, type Removed } from './changes.ts';
import { db, type Playlist, type Settings } from './db.ts';
import { goToLogin, spotify } from './spotify.ts';
import { planPlaylists, runWrites, type NewPlaylist } from './writes.ts';

interface State {
  busy: boolean;
  message: string;
  error: string;
  loginNeeded: boolean;
  /** Playlists created just now. */
  created: Playlist[];
  /** The playlist removed just now, which undo brings back. */
  removed: Removed | null;
}
const IDLE: State = { busy: false, message: '', error: '', loginNeeded: false, created: [], removed: null };

export interface Writes extends State {
  /** Playlists still to be created, also from an earlier visit. */
  waiting: number;
  allowed: boolean;
  allow: () => Promise<void>;
  owns: (playlist: Playlist) => boolean;
  create: (playlists: NewPlaylist[]) => Promise<void>;
  resume: () => Promise<void>;
  discard: () => Promise<void>;
  rename: (playlist: Playlist, name: string) => Promise<void>;
  remove: (playlist: Playlist) => Promise<void>;
  undo: () => Promise<void>;
  dismiss: () => void;
}

export function useWrites({ clientId, scope, userId }: Partial<Settings>): Writes {
  const [state, setState] = useState(IDLE);
  const waiting = useLiveQuery(() => db.writeJobs.count(), []) ?? 0;
  const allowed = canWrite(scope);
  const allow = () => goToLogin(clientId!, { write: true });

  /** Runs one change at a time. Work returns what to show after it. */
  async function change(work: (report: (message: string) => void) => Promise<Partial<State>>, removed: Removed | null = null) {
    await navigator.locks.request('sortwave-write', { ifAvailable: true }, async lock => {
      if (!lock) return setState({ ...IDLE, removed, error: 'Another Sortwave tab is changing playlists. Try again when it is done.' });
      const report = (message: string) => setState({ ...IDLE, busy: true, message });
      report('Waiting for the refresh to finish');
      try {
        // A refresh that runs at the same time could undo the change in the stored library.
        const result = await navigator.locks.request('sortwave-sync', () => work(report));
        setState({ ...IDLE, ...result });
      } catch (e) {
        const error = e instanceof TypeError ? 'The connection to Spotify was lost.' : e instanceof Error ? e.message : String(e);
        setState({ ...IDLE, removed, error, loginNeeded: e instanceof LoginNeededError });
      }
    });
  }

  async function resume() {
    if (!allowed) return allow();
    await change(async report => ({ created: await runWrites(spotify, report) }));
  }

  return {
    ...state, waiting, allowed, allow, resume,
    owns: playlist => playlist.ownerId === userId,
    async create(playlists) {
      await planPlaylists(playlists);
      await resume();
    },
    async discard() {
      await db.writeJobs.clear();
      setState(IDLE);
    },
    rename: (playlist, name) => change(async report => {
      report(`Renaming ${playlist.name}`);
      await rename(spotify, playlist, name);
      return {};
    }),
    remove: playlist => change(async report => {
      report(`Removing ${playlist.name}`);
      return { removed: await remove(spotify, playlist) };
    }),
    undo: () => change(async report => {
      report(`Bringing back ${state.removed!.playlist.name}`);
      await undoRemove(spotify, state.removed!);
      return {};
    }, state.removed),
    dismiss: () => setState(IDLE),
  };
}
