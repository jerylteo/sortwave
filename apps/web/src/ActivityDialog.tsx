import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { describe, setSkipped } from './activity.ts';
import { db, DEMO } from './db.ts';
import { number } from './format.ts';
import { SpotifyLink } from './SpotifyLink.tsx';

const SONGS_SHOWN = 100;
const time = (at: number) => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** What the user changed with Sortwave, newest first, with the songs of each change. */
export function ActivityDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const entries = useLiveQuery(() => db.activity.orderBy('id').reverse().toArray(), []);
  const skipped = useLiveQuery(() => db.skipped.toCollection().primaryKeys(), []);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="activity-title" className="activity">
    <div className="bar"><h2 id="activity-title">Activity</h2><button className="btn alt" onClick={onClose}>Close</button></div>
    <p className="dim">What you changed with Sortwave. Logging out clears this list.</p>
    {entries?.length === 0 && <p>Nothing yet.</p>}
    {entries?.map((entry, i) => <details key={entry.id} open={i === 0}>
      <summary><span>{describe(entry)}</span><time className="dim" dateTime={new Date(entry.at).toISOString()}>{time(entry.at)}</time></summary>
      {!DEMO && entry.playlistId && entry.kind !== 'remove' && <p><a href={`https://open.spotify.com/playlist/${entry.playlistId}`} target="_blank" rel="noreferrer">Open {entry.playlistName} in Spotify</a></p>}
      {entry.songs.length > 0 && <ul>{entry.songs.slice(0, SONGS_SHOWN).map(song => <li key={song.id}>
        <SpotifyLink kind="track" id={song.id}>{song.name}</SpotifyLink> <span className="dim">{song.artists}</span></li>)}
        {entry.songs.length > SONGS_SHOWN && <li className="dim">and {number(entry.songs.length - SONGS_SHOWN)} more</li>}</ul>}
      {entry.kind === 'skip' && entry.songs.filter(s => skipped?.includes(s.id)).map(song =>
        <button key={song.id} className="btn alt" onClick={() => setSkipped(song.id, false)}>Put back in New likes</button>)}
    </details>)}
  </dialog>;
}
