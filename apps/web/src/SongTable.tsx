import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { genreLabel } from '@sortwave/genre';
import { countryLabel, dateLabel } from './format.ts';
import { useGenres } from './GenreChanges.tsx';
import { GenreDialog } from './GenreDialog.tsx';
import { SpotifyLink } from './SpotifyLink.tsx';
import { addedAt, groupColor, isGuess, SOURCE_LABELS, type Song } from './library.ts';

interface Props {
  songs: Song[];
  /** One more button for each song. */
  extra?: (song: Song) => ReactNode;
  /** Adds a playlist column in place of the year. */
  playlistCell?: (song: Song) => ReactNode;
  /** The list whose date added is shown: "liked", a playlist ID, or empty for anywhere. */
  place?: string;
}

/** Songs with their genre, and buttons to confirm or change it. */
export function SongTable({ songs, extra, playlistCell, place = '' }: Props) {
  const [editing, setEditing] = useState<Song | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const focusedRow = useRef<number | null>(null);
  // A button can vanish with its row after a change, so keep keyboard users in the same place.
  useEffect(() => {
    if (focusedRow.current === null || document.activeElement !== document.body) return;
    const rows = body.current!.rows;
    rows[Math.min(focusedRow.current, rows.length - 1)]?.querySelector<HTMLElement>('.actions button:not(:disabled)')?.focus({ preventScroll: true });
  });
  return <>
    <table>
      <thead><tr><th>Song</th><th>Genre</th><th>How it was found</th>{playlistCell ? <><th><span className="sr-only">Genre actions</span></th><th>Playlist</th></> : <><th className="year">Year</th><th className="added">Added</th><th><span className="sr-only">Actions</span></th></>}</tr></thead>
      <tbody ref={body}
        onFocus={e => { focusedRow.current = e.target.closest('tr')!.sectionRowIndex; }}
        onBlur={e => { if (e.relatedTarget || document.contains(e.target) && !e.target.matches(':disabled')) focusedRow.current = null; }}>{songs.map(song => <SongRow key={song.track.id} song={song} playlist={playlistCell?.(song)} added={addedAt(song, place)} onEdit={() => setEditing(song)}>{extra?.(song)}</SongRow>)}</tbody>
    </table>
    {editing && <GenreDialog song={editing} onClose={() => setEditing(null)} />}
  </>;
}

function SongRow({ song, playlist, added, onEdit, children }: { song: Song; playlist?: ReactNode; added: string; onEdit: () => void; children?: ReactNode }) {
  const { track, genre, group, source } = song;
  const genres = useGenres();
  return <tr>
    <th scope="row"><SpotifyLink kind="track" id={track.id}>{track.name}</SpotifyLink>
      <span className="small dim">{track.artists.map(a => a.name).join(', ')}{song.countries.length > 0 && ` · ${song.countries.map(countryLabel).join(', ')}`}</span></th>
    <td>{genre ? <><i className="swatch" style={{ '--c': groupColor(group) } as CSSProperties} />{genreLabel(genre)}<span className="small dim">{group ?? 'Too broad to sort by'}</span></> : <span className="dim">None</span>}</td>
    <td className={isGuess(source) ? 'warn' : 'dim'}>{SOURCE_LABELS[source]}</td>
    {!playlist && <><td className="count year">{track.releaseYear}</td><td className="dim added">{dateLabel(added)}</td></>}
    <td><div className="actions">
      {genre && isGuess(source) && <button className="btn alt" onClick={() => genres.set([track], genre)} aria-label={`Confirm the genre of ${track.name}`}>Confirm</button>}
      <button className="btn alt" onClick={onEdit} aria-label={`Change the genre of ${track.name}`}>Change</button>
      {children}
    </div></td>
    {playlist && <td className="file-cell">{playlist}</td>}
  </tr>;
}
