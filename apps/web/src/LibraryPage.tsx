import { useMemo, useState, type CSSProperties } from 'react';
import { genreLabel } from '@sortwave/genre';
import type { PageProps } from './Dashboard.tsx';
import { FilterBar } from './FilterBar.tsx';
import { number } from './format.ts';
import { GenreDialog, setGenre } from './GenreDialog.tsx';
import { filterSongs, groupColor, isGuess, SOURCE_LABELS, type Song } from './library.ts';

const PAGE = 100;

export function LibraryPage({ songs, playlists, filters, onChange, notices }: PageProps) {
  const [page, setPage] = useState({ filters, rows: PAGE });
  const [editing, setEditing] = useState<Song | null>(null);
  const found = useMemo(() => filterSongs(songs, filters).sort((a, b) => a.track.name.localeCompare(b.track.name)), [songs, filters]);
  const rows = page.filters === filters ? page.rows : PAGE; // new filters start at the top

  return <>
    <section className="short-hero"><div className="wrap"><div className="hero-text">
      <h1>Library</h1><p>Confirm a guess or change a genre. Your changes stay in this browser.</p>{notices}
    </div></div><div id="horizon" /></section>
    <FilterBar filters={filters} count={found.length} playlists={playlists} onChange={onChange} />
    <div className="wrap grid"><section className="panel full" aria-label="Songs">
      <input type="search" aria-label="Search songs" placeholder="Search by song, artist or genre" value={filters.text} onChange={e => onChange({ text: e.target.value })} />
      {found.length > 0 ? <table>
        <thead><tr><th>Song</th><th>Genre</th><th>How it was found</th><th>Year</th><th aria-label="Actions" /></tr></thead>
        <tbody>{found.slice(0, rows).map(song => <SongRow key={song.track.id} song={song} onEdit={() => setEditing(song)} />)}</tbody>
      </table> : <p>No songs match. Try a different search or clear the filters.</p>}
      {found.length > rows && <button className="btn alt" onClick={() => setPage({ filters, rows: rows + PAGE })}>Show {number(Math.min(PAGE, found.length - rows))} more</button>}
    </section></div>
    {editing && <GenreDialog song={editing} onClose={() => setEditing(null)} />}
  </>;
}

function SongRow({ song, onEdit }: { song: Song; onEdit: () => void }) {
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
    </div></td>
  </tr>;
}
