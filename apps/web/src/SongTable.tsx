import { useState, type CSSProperties, type ReactNode } from 'react';
import { genreLabel } from '@sortwave/genre';
import { GenreDialog, setGenre } from './GenreDialog.tsx';
import { groupColor, isGuess, SOURCE_LABELS, type Song } from './library.ts';

/** Songs with their genre, and buttons to confirm or change it. */
export function SongTable({ songs, extra }: { songs: Song[]; /** One more button for each song. */ extra?: (song: Song) => ReactNode }) {
  const [editing, setEditing] = useState<Song | null>(null);
  return <>
    <table>
      <thead><tr><th>Song</th><th>Genre</th><th>How it was found</th><th>Year</th><th aria-label="Actions" /></tr></thead>
      <tbody>{songs.map(song => <SongRow key={song.track.id} song={song} onEdit={() => setEditing(song)}>{extra?.(song)}</SongRow>)}</tbody>
    </table>
    {editing && <GenreDialog song={editing} onClose={() => setEditing(null)} />}
  </>;
}

function SongRow({ song, onEdit, children }: { song: Song; onEdit: () => void; children?: ReactNode }) {
  const { track, genre, group, source } = song;
  return <tr>
    <th scope="row"><a href={`https://open.spotify.com/track/${track.id}`} target="_blank" rel="noreferrer">{track.name}</a>
      <span className="small dim">{track.artists.map(a => a.name).join(', ')}</span></th>
    <td>{genre ? <><i className="swatch" style={{ '--c': groupColor(group) } as CSSProperties} />{genreLabel(genre)}<span className="small dim">{group ?? 'Too broad to sort by'}</span></> : <span className="dim">None</span>}</td>
    <td className={isGuess(source) ? 'warn' : 'dim'}>{SOURCE_LABELS[source]}</td>
    <td className="count year">{track.releaseYear}</td>
    <td><div className="actions">
      {genre && isGuess(source) && <button className="btn alt" onClick={() => setGenre(song, genre)} aria-label={`Confirm the genre of ${track.name}`}>Confirm</button>}
      <button className="btn alt" onClick={onEdit} aria-label={`Change the genre of ${track.name}`}>Change</button>
      {children}
    </div></td>
  </tr>;
}
