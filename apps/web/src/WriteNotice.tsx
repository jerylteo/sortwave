import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEMO } from './db.ts';
import { songCount } from './format.ts';
import { SpotifyLink } from './SpotifyLink.tsx';
import type { Writes } from './useWrites.ts';

const playlistCount = (n: number) => `${n} ${n === 1 ? 'playlist' : 'playlists'}`;

/** Progress and result of changing playlists, on every page. */
export function WriteNotice({ writes, onDetails }: { writes: Writes; /** Opens the activity log. */ onDetails: () => void }) {
  const { busy, message, error, waiting, created, removed, filed, skipped, allowed, loginNeeded } = writes;
  const added = filed.flatMap(f => f.trackIds);
  const only = useLiveQuery(async () => added.length === 1 ? db.tracks.get(added[0]!) : undefined, [added[0], added.length]);
  const details = <button className="btn alt" onClick={onDetails}>Details</button>;
  if (busy) return <p role="status">{message}</p>;
  if (created.length) return <div className="notice good" role="status">
    <span>Created {playlistCount(created.length)} {DEMO ? 'in the demo' : 'in Spotify'}: {created.map((p, i) => <span key={p.id}>{i > 0 && ', '}<SpotifyLink kind="playlist" id={p.id}>{p.name}</SpotifyLink></span>)}</span>
    <span className="actions">{details}<button className="btn alt" onClick={writes.dismiss}>Close</button></span>
  </div>;
  if (removed) return <div className="notice good" role="status">
    <span>{error} {removed.playlist.name} is removed from {DEMO ? 'the demo' : 'your Spotify library'}.</span>
    <span className="actions"><button className="btn" onClick={writes.undo}>Undo</button>{details}<button className="btn alt" onClick={writes.dismiss}>Close</button></span>
  </div>;
  if (filed.length) return <div className="notice good" role="status">
    <span>{error} Added {only ? `${only.name} by ${only.artists.map(a => a.name).join(', ')}` : songCount(added.length)} to {[...new Set(filed.map(f => f.playlist.name))].join(', ')}.</span>
    <span className="actions"><button className="btn" onClick={writes.undo}>Undo</button>{details}<button className="btn alt" onClick={writes.dismiss}>Close</button></span>
  </div>;
  if (skipped) return <div className="notice good" role="status">
    <span>Skipped {skipped.name} by {skipped.artists.map(a => a.name).join(', ')}. It stays in your liked songs.</span>
    <span className="actions"><button className="btn" onClick={writes.undo}>Undo</button>{details}<button className="btn alt" onClick={writes.dismiss}>Close</button></span>
  </div>;
  if (!waiting) return error ? <div className="notice" role="alert"><span>{error}</span><button className="btn alt" onClick={writes.dismiss}>Close</button></div> : null;
  return <div className="notice" role="alert">
    <span>{error} {playlistCount(waiting)} still to create.{!allowed && ' Spotify needs your permission first.'}</span>
    <span className="actions">
      {/* A login that ran out is handled by the login notice after a refresh. */}
      <button className="btn" onClick={writes.resume} disabled={loginNeeded}>{allowed ? 'Create now' : 'Allow in Spotify'}</button>
      <button className="btn alt" onClick={writes.discard}>Cancel</button>
    </span>
  </div>;
}
