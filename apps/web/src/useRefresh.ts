import { useCallback, useEffect, useState } from 'react';
import { LoginNeededError } from '@sortwave/spotify';
import { DEMO } from './db.ts';
import { lookUpGenres } from './genres.ts';
import { spotify } from './spotify.ts';
import { syncLibrary } from './sync.ts';

export interface Refresh { busy: boolean; message: string; error: string; loginNeeded: boolean; run: () => void }

/** Syncs when the page opens and when run is called. Only one tab syncs at a time. */
export function useRefresh(): Refresh {
  const [state, setState] = useState({ busy: false, message: '', error: '', loginNeeded: false });
  const run = useCallback(() => {
    if (DEMO) return;
    void navigator.locks.request('sortwave-sync', { ifAvailable: true }, async lock => {
      if (!lock) return;
      const report = (message: string) => setState({ busy: true, message, error: '', loginNeeded: false });
      report('Connecting to Spotify');
      const errors: unknown[] = [];
      await syncLibrary(spotify, report).catch(e => errors.push(e));
      report('Looking up genres. The first time, and once a month, this downloads 32 MB.');
      await lookUpGenres().catch(e => errors.push(e));
      setState({
        busy: false, message: '', loginNeeded: errors.some(e => e instanceof LoginNeededError),
        error: errors.map(e => e instanceof TypeError ? 'No connection to Spotify.' : e instanceof Error ? e.message : String(e)).join(' '),
      });
    });
  }, []);
  useEffect(run, [run]);
  return { ...state, run };
}
