import { useCallback, useEffect, useState } from 'react';
import { LoginNeededError, LoginRefusedError, SpotifyError } from '@sortwave/spotify';
import { DEMO } from './db.ts';
import { findInFile, lookUpGenres } from './genres.ts';
import { spotify } from './spotify.ts';
import { syncLibrary, type Report } from './sync.ts';

/** What the user can do about an error. */
export type Problem = 'login' | 'refused' | 'offline' | 'other';
interface State {
  busy: boolean;
  message: string;
  /** From 0 to 1, or null when it is not known. */
  done: number | null;
  error: string;
  problem: Problem | null;
}
export interface Refresh extends State {
  run: () => void;
  /** Also reads these playlists, which do not count. */
  runFor: (viewed: ReadonlySet<string>) => void;
}

function problemOf(error: unknown): Problem {
  if (error instanceof LoginNeededError) return 'login';
  if (error instanceof LoginRefusedError || (error instanceof SpotifyError && error.status === 403)) return 'refused';
  return error instanceof TypeError ? 'offline' : 'other';
}
const textOf = (error: unknown) => error instanceof TypeError ? 'No connection to Spotify.' : error instanceof Error ? error.message : String(error);

const IDLE: State = { busy: false, message: '', done: null, error: '', problem: null };

/** Syncs when the page opens and when run is called. Only one tab syncs at a time. */
export function useRefresh(): Refresh {
  const [state, setState] = useState<State>({ ...IDLE, busy: !DEMO });
  const runFor = useCallback((viewed: ReadonlySet<string>) => {
    if (DEMO) return;
    void navigator.locks.request('sortwave-sync', { ifAvailable: true }, async lock => {
      if (!lock) return setState(IDLE);
      const report: Report = (message, done) => setState({ ...IDLE, busy: true, message, done: done ?? null });
      report('Connecting to Spotify');
      const errors: unknown[] = [];
      await syncLibrary(spotify, report, Date.now(), viewed).catch(e => errors.push(e));
      report('Looking up genres');
      await lookUpGenres(findInFile(share => share < 1 ? report('Downloading the genre file. It is about 30 MB, and only needed again when the genres change.', share) : report('Looking up genres')))
        .catch(e => errors.push(e));
      const problems = errors.map(problemOf);
      setState({ ...IDLE, error: errors.map(textOf).join(' '), problem: problems.find(p => p === 'login') ?? problems[0] ?? null });
    });
  }, []);
  const run = useCallback(() => runFor(new Set()), [runFor]);
  useEffect(run, [run]);
  return { ...state, run, runFor };
}
