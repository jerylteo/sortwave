import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEMO } from './db.ts';
import { playlistCount, songCount } from './format.ts';
import { namesOf } from './lists.ts';
import { SpotifyLink } from './SpotifyLink.tsx';
import type { Writes } from './useWrites.ts';

/** Progress and result of changing playlists, on every page. */
export function WriteNotice({ writes, onDetails }: { writes: Writes; /** Opens the activity log. */ onDetails: () => void }) {
  const { busy, message, error, waiting, created, removed, chosen, filed, skipped, allowed, loginNeeded } = writes;
  const added = filed.flatMap(f => f.trackIds);
  const only = useLiveQuery(async () => added.length === 1 ? db.tracks.get(added[0]!) : undefined, [added[0], added.length]);
  if (busy) return <div className="notice good" role="status"><span>{message}</span></div>;

  const results: ReactNode[] = [];
  if (created.length) results.push(<>Created {playlistCount(created.length)} {DEMO ? 'in the demo' : 'in Spotify'}: {created.map((p, i) => <span key={p.id}>{i > 0 && ', '}<SpotifyLink kind="playlist" id={p.id}>{p.name}</SpotifyLink></span>)}.</>);
  if (removed) results.push(`${removed.playlist.name} is removed from ${DEMO ? 'the demo' : 'your Spotify library'}.`);
  if (chosen?.added.length) results.push(`Added ${namesOf(chosen.added)} to Sortwave.`);
  if (chosen?.leftOut.length) results.push(`Removed ${namesOf(chosen.leftOut)} from Sortwave. Nothing changed in Spotify.`);
  if (filed.length) results.push(`Added ${only ? `${only.name} by ${only.artists.map(a => a.name).join(', ')}` : songCount(added.length)} to ${[...new Set(filed.map(f => f.playlist.name))].join(', ')}.`);
  if (skipped) results.push(`Skipped ${skipped.name} by ${skipped.artists.map(a => a.name).join(', ')}. It stays in your liked songs.`);

  return <>
    {results.length > 0 && <div className="notice good" role="status">
      <span>{error} {results.map((result, i) => <span key={i}>{result} </span>)}</span>
      <span className="actions"><button className="btn" onClick={writes.undo}>Undo</button><button className="btn alt" onClick={onDetails}>Details</button><button className="btn alt" onClick={writes.dismiss}>Close</button></span>
    </div>}
    {waiting > 0 && <div className="notice" role="alert">
      <span>{!results.length && error} {playlistCount(waiting)} still to create.{!allowed && ' Spotify needs your permission first.'}</span>
      <span className="actions">
        {/* A login that ran out is handled by the login notice after a refresh. */}
        <button className="btn" onClick={writes.resume} disabled={loginNeeded}>{allowed ? 'Create now' : 'Allow in Spotify'}</button>
        <button className="btn alt" onClick={writes.discard}>Cancel</button>
      </span>
    </div>}
    {!waiting && !results.length && error && <div className="notice" role="alert"><span>{error}</span><button className="btn alt" onClick={writes.dismiss}>Close</button></div>}
  </>;
}
