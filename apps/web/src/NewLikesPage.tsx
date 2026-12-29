import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { PageProps } from './Dashboard.tsx';
import { db } from './db.ts';
import { songCount } from './format.ts';
import { isSure, suggester } from './inbox.ts';
import type { Song } from './library.ts';
import { SongTable } from './SongTable.tsx';

const ROWS = 50;

export function NewLikesPage({ songs, playlists, inbox, notices, writes }: PageProps) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [rows, setRows] = useState(ROWS);
  const destinations = useLiveQuery(() => db.destinations.toArray(), []);
  const own = useMemo(() => playlists.filter(p => writes.owns(p)).sort((a, b) => a.name.localeCompare(b.name)), [playlists, writes]);
  const suggest = useMemo(() => suggester(songs, new Set(own.map(p => p.id)), destinations ?? []), [songs, own, destinations]);
  const target = (song: Song) => own.find(p => p.id === (picked[song.track.id] ?? suggest(song)));
  const sure = inbox.filter(s => isSure(s) && target(s));

  async function file(list: Song[]) {
    // Remember the user's own choice for the next song of this genre.
    await db.destinations.bulkPut(list.filter(s => s.group && picked[s.track.id]).map(s => ({ group: s.group!, playlistId: picked[s.track.id]! })));
    const byPlaylist = Map.groupBy(list.filter(target), song => target(song)!);
    await writes.file([...byPlaylist].map(([playlist, its]) => ({ playlist, trackIds: its.map(s => s.track.id) })));
  }

  return <>
    <section className="short-hero"><div className="wrap"><div className="hero-text">
      <h1>{inbox.length ? `File ${inbox.length} new ${inbox.length === 1 ? 'like' : 'likes'}` : 'All new likes are filed'}</h1>
      <p>These are recent likes that are in none of your own playlists. Each one suggests the playlist that already leans towards its genre.</p>{notices}
    </div></div><div id="horizon" /></section>
    <div className="wrap"><section className="panel inbox" aria-label="New likes">
      {inbox.length ? <>
        <div className="bar">
          <p className="dim">Songs with a guessed genre wait until you confirm the genre or file them one by one.</p>
          <button className="btn" disabled={(writes.allowed && !sure.length) || writes.busy} onClick={() => file(sure)}>{!writes.allowed && !sure.length ? 'Allow filing in Spotify' : `${writes.allowed ? 'File' : 'Allow and file'} ${sure.length} sure ${sure.length === 1 ? 'song' : 'songs'}`}</button>
        </div>
        <SongTable songs={inbox.slice(0, rows)} playlistCell={song => <div className="file">
          <select aria-label={`Playlist for ${song.track.name}`} value={target(song)?.id ?? ''} onChange={e => setPicked({ ...picked, [song.track.id]: e.target.value })}>
            <option value="" disabled>Choose a playlist</option>
            {own.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn" disabled={!target(song) || writes.busy} aria-label={`File ${song.track.name}`} onClick={() => file([song])}>File</button>
          <button className="btn alt" aria-label={`Skip ${song.track.name}`} disabled={writes.busy} onClick={() => writes.skip(song.track)}>Skip</button>
        </div>} />
        {inbox.length > rows && <button className="btn alt more" onClick={() => setRows(rows + ROWS)}>Show more of {songCount(inbox.length)}</button>}
      </> : <p>Songs you like in Spotify show up here after the next refresh.</p>}
    </section></div>
  </>;
}
