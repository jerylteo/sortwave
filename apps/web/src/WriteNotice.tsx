import { songCount } from './format.ts';
import type { Writes } from './useWrites.ts';

const playlistCount = (n: number) => `${n} ${n === 1 ? 'playlist' : 'playlists'}`;

/** Progress and result of changing playlists, on every page. */
export function WriteNotice({ writes }: { writes: Writes }) {
  const { busy, message, error, waiting, created, removed, filed, allowed, loginNeeded } = writes;
  if (busy) return <p role="status">{message}</p>;
  if (created.length) return <div className="notice good" role="status">
    <span>Created {playlistCount(created.length)} in Spotify: {created.map((p, i) => <span key={p.id}>{i > 0 && ', '}<a href={`https://open.spotify.com/playlist/${p.id}`} target="_blank" rel="noreferrer">{p.name}</a></span>)}</span>
    <button className="btn alt" onClick={writes.dismiss}>Close</button>
  </div>;
  if (removed) return <div className="notice good" role="status">
    <span>{error} {removed.playlist.name} is removed from your Spotify library.</span>
    <span className="actions"><button className="btn" onClick={writes.undo}>Undo</button><button className="btn alt" onClick={writes.dismiss}>Close</button></span>
  </div>;
  if (filed.length) return <div className="notice good" role="status">
    <span>{error} Added {songCount(filed.reduce((sum, f) => sum + f.trackIds.length, 0))} to {[...new Set(filed.map(f => f.playlist.name))].join(', ')}.</span>
    <span className="actions"><button className="btn" onClick={writes.undo}>Undo</button><button className="btn alt" onClick={writes.dismiss}>Close</button></span>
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
