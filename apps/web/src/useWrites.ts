import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { canWrite, LoginNeededError, type SpotifyTrack } from '@sortwave/spotify';
import { setSkipped } from './activity.ts';
import { remove, rename, undoRemove, type Removed } from './changes.ts';
import { db, type Playlist, type Settings } from './db.ts';
import { choosePlaylists, undoChoice, type Chosen } from './lists.ts';
import { fileSongs, undoFiling, type Filed } from './filing.ts';
import { lookUpNewSongs } from './genres.ts';
import { goToLogin, spotify } from './spotify.ts';
import type { SplitPlan } from './split.ts';
import { planPlaylists, runWrites, type NewPlaylist } from './writes.ts';

interface State {
  busy: boolean;
  message: string;
  error: string;
  loginNeeded: boolean;
  /** Playlists created just now, which undo removes. */
  created: Playlist[];
  /** The playlist removed just now, which undo brings back. */
  removed: Removed | null;
  /** Playlists added to or taken out of Sortwave just now, which undo reverses. */
  chosen: Chosen | null;
  /** Songs added to playlists just now, which undo takes out. */
  filed: Filed[];
  /** The new like skipped just now, which undo puts back. */
  skipped: SpotifyTrack | null;
}
const IDLE: State = { busy: false, message: '', error: '', loginNeeded: false, created: [], removed: null, chosen: null, filed: [], skipped: null };

export interface Writes extends State {
  /** Playlists still to be created, also from an earlier visit. */
  waiting: number;
  allowed: boolean;
  allow: () => Promise<void>;
  owns: (playlist: Playlist) => boolean;
  create: (playlists: NewPlaylist[]) => Promise<void>;
  /** Creates playlists and adds to the ones from an earlier split. */
  split: (plan: SplitPlan) => Promise<void>;
  resume: () => Promise<void>;
  discard: () => Promise<void>;
  rename: (playlist: Playlist, name: string) => Promise<void>;
  remove: (playlist: Playlist) => Promise<void>;
  /** Sets which playlists count in Sortwave, by ID. Nothing changes in Spotify. */
  choose: (counted: Map<string, boolean>) => Promise<void>;
  file: (songs: Filed[]) => Promise<void>;
  skip: (track: SpotifyTrack) => Promise<void>;
  undo: () => Promise<void>;
  dismiss: () => void;
}

export function useWrites({ clientId, scope, userId }: Partial<Settings>): Writes {
  const [state, setState] = useState(IDLE);
  const waiting = useLiveQuery(() => db.writeJobs.count(), []) ?? 0;
  const allowed = canWrite(scope);
  const allow = () => goToLogin(clientId!, { write: true });

  /** Runs one change at a time. Work returns what to show after it. Keep is shown when it fails. */
  async function change(work: (report: (message: string) => void) => Promise<Partial<State>>, keep: Partial<State> = {}) {
    await navigator.locks.request('sortwave-write', { ifAvailable: true }, async lock => {
      if (!lock) return setState({ ...IDLE, ...keep, error: 'Another Sortwave tab is changing playlists. Try again when it is done.' });
      const report = (message: string) => setState({ ...IDLE, busy: true, message });
      report('Waiting for the refresh to finish');
      try {
        // A refresh that runs at the same time could undo the change in the stored library.
        const result = await navigator.locks.request('sortwave-sync', () => work(report));
        setState({ ...IDLE, ...result });
      } catch (e) {
        const error = e instanceof TypeError ? 'The connection to Spotify was lost.' : e instanceof Error ? e.message : String(e);
        setState({ ...IDLE, ...keep, error, loginNeeded: e instanceof LoginNeededError });
      }
    });
  }

  async function resume() {
    if (!allowed) return allow();
    await change(async report => ({ created: await runWrites(spotify, report) }));
  }

  /** Collects what worked in filed, so that undo also works after a failure. */
  async function addTo(songs: Filed[], filed: Filed[], report: (message: string) => void) {
    try {
      for (const { playlist, trackIds } of songs.filter(s => s.trackIds.length)) {
        report(`Adding songs to ${playlist.name}`);
        await fileSongs(spotify, playlist, trackIds, done => filed.push(done));
      }
    } finally {
      // Filing reads a playlist again when it changed in Spotify, and that can bring in new songs.
      await lookUpNewSongs();
    }
  }

  return {
    ...state, waiting, allowed, allow, resume,
    owns: playlist => playlist.ownerId === userId,
    async create(playlists) {
      await planPlaylists(playlists);
      await resume();
    },
    async split({ create, update }) {
      // Only new playlists are stored to go on after the login.
      if (!allowed && update.length) return allow();
      await planPlaylists(create);
      if (!update.some(u => u.trackIds.length)) return resume();
      const filed: Filed[] = [];
      await change(async report => {
        await addTo(update, filed, report);
        return { filed, created: await runWrites(spotify, report) };
      }, { filed });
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
    async choose(counted) {
      const chosen = await choosePlaylists(counted, userId);
      if (chosen.added.length || chosen.leftOut.length) setState({ ...IDLE, chosen });
    },
    async file(songs) {
      if (!allowed) return allow();
      const filed: Filed[] = [];
      await change(async report => {
        await addTo(songs, filed, report);
        return { filed };
      }, { filed });
    },
    async skip(track) {
      await setSkipped(track.id, true);
      setState({ ...IDLE, skipped: track });
    },
    undo: async () => {
      const { removed, skipped, chosen } = state;
      if (chosen) {
        await undoChoice(chosen);
        return setState(IDLE);
      }
      if (skipped) {
        await setSkipped(skipped.id, false);
        return setState(IDLE);
      }
      // What is undone leaves these lists, so that a failed undo can go on.
      const created = [...state.created], filed = [...state.filed];
      await change(async report => {
        if (removed) {
          report(`Bringing back ${removed.playlist.name}`);
          await undoRemove(spotify, removed);
        }
        while (created.length) {
          report(`Removing ${created[0]!.name}`);
          await remove(spotify, created[0]!);
          created.shift();
        }
        while (filed.length) {
          report(`Taking songs out of ${filed[0]!.playlist.name}`);
          await undoFiling(spotify, filed[0]!);
          filed.shift();
        }
        return {};
      }, { removed, created, filed });
    },
    dismiss: () => setState(IDLE),
  };
}
