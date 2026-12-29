import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { canWrite, LoginNeededError, type SpotifyTrack } from '@sortwave/spotify';
import { takeAfterLogin, type AfterLogin } from './afterLogin.ts';
import { setSkipped } from './activity.ts';
import { remove, rename, undoRemove, type Removed } from './changes.ts';
import { db, type Playlist, type Settings } from './db.ts';
import { choosePlaylists, isCounted, undoChoice, type Chosen } from './lists.ts';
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
  owns: (playlist: Playlist) => boolean;
  /** Whether it counts in Sortwave. */
  counts: (playlist: Playlist) => boolean;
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
  /** Asks Spotify for permission. The change runs when the user comes back. */
  const allow = (then?: AfterLogin) => goToLogin(clientId!, { write: true, then });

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
    if (!allowed) return allow({ kind: 'resume' });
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

  async function split({ create, update }: SplitPlan) {
    if (!allowed && update.length) return allow({ kind: 'split', create, update: update.map(u => ({ playlistId: u.playlist.id, trackIds: u.trackIds })) });
    await planPlaylists(create);
    if (!update.some(u => u.trackIds.length)) return resume();
    const filed: Filed[] = [];
    await change(async report => {
      await addTo(update, filed, report);
      return { filed, created: create.length ? await runWrites(spotify, report) : [] };
    }, { filed });
  }

  const renameTo = (playlist: Playlist, name: string) => change(async report => {
    report(`Renaming ${playlist.name}`);
    await rename(spotify, playlist, name);
    return {};
  });
  const removeIt = (playlist: Playlist) => change(async report => {
    report(`Removing ${playlist.name}`);
    return { removed: await remove(spotify, playlist) };
  });

  async function runAfterLogin(then: AfterLogin) {
    if (then.kind === 'resume') return resume();
    const ids = then.kind === 'split' ? then.update.map(u => u.playlistId) : [then.playlistId];
    // The refresh that starts with the page can find that a playlist is gone, or that this is another account.
    setState({ ...IDLE, busy: true, message: 'Waiting for the refresh to finish' });
    const found = new Map((await navigator.locks.request('sortwave-sync', () => db.playlists.bulkGet(ids))).filter(p => p !== undefined).map(p => [p.id, p]));
    if (ids.some(id => !found.has(id))) return setState({ ...IDLE, error: 'The playlist is not in your Spotify library any more, so nothing was changed.' });
    if (then.kind === 'split') return split({ create: then.create, update: then.update.map(u => ({ playlist: found.get(u.playlistId)!, trackIds: u.trackIds })) });
    const playlist = found.get(then.playlistId)!;
    return then.kind === 'rename' ? renameTo(playlist, then.name) : removeIt(playlist);
  }
  useEffect(() => {
    const then = takeAfterLogin();
    if (then && allowed) void runAfterLogin(then);
  }, []);

  return {
    ...state, waiting, allowed, resume, split,
    owns: playlist => playlist.ownerId === userId,
    counts: playlist => isCounted(playlist, userId),
    async create(playlists) {
      await planPlaylists(playlists);
      await resume();
    },
    async discard() {
      await db.writeJobs.clear();
      setState(IDLE);
    },
    rename: async (playlist, name) => allowed ? renameTo(playlist, name) : allow({ kind: 'rename', playlistId: playlist.id, name }),
    remove: async playlist => allowed ? removeIt(playlist) : allow({ kind: 'remove', playlistId: playlist.id }),
    async choose(counted) {
      const chosen = await choosePlaylists(counted, userId);
      if (chosen.added.length || chosen.leftOut.length) setState({ ...IDLE, chosen });
    },
    async file(songs) {
      if (songs.length) return split({ create: [], update: songs });
      if (!allowed) return allow();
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
