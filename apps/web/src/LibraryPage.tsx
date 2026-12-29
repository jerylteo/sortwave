import { useMemo, useState } from 'react';
import { CorrectionsBar } from './CorrectionsBar.tsx';
import type { PageProps } from './Dashboard.tsx';
import { FilterBar } from './FilterBar.tsx';
import { number } from './format.ts';
import { filterSongs, newestFirst } from './library.ts';
import { SongTable } from './SongTable.tsx';

const PAGE = 100;

export function LibraryPage({ songs, places, loading, filters, onChange, notices, writes }: PageProps) {
  const [page, setPage] = useState({ filters, rows: PAGE });
  const found = useMemo(() => newestFirst(filterSongs(songs, filters), filters.place), [songs, filters]);
  const forCountries = useMemo(() => filterSongs(songs, filters, 'country'), [songs, filters]);
  const forGenres = useMemo(() => filterSongs(songs, filters, 'genre'), [songs, filters]);
  const rows = page.filters === filters ? page.rows : PAGE; // new filters start at the top

  return <>
    <section className="short-hero"><div className="wrap"><div className="hero-text">
      <h1>Library</h1><p>Confirm a guess or change a genre. Your changes stay in this browser. Export them to keep a copy or to use them in another browser.</p><CorrectionsBar />{notices}
    </div></div><div id="horizon" /></section>
    <FilterBar filters={filters} songs={found} forGenres={forGenres} forCountries={forCountries} writes={writes} playlists={places} loading={loading} onChange={onChange} />
    <div className="wrap grid"><section className="panel full" aria-label="Songs">
      <input type="search" aria-label="Search songs" placeholder="Search by song, artist or genre" value={filters.text} onChange={e => onChange({ text: e.target.value })} />
      {found.length > 0 ? <SongTable songs={found.slice(0, rows)} place={filters.place} /> : <p>No songs match. Try a different search or clear the filters.</p>}
      {found.length > rows && <button className="btn alt" onClick={() => setPage({ filters, rows: rows + PAGE })}>Show {number(Math.min(PAGE, found.length - rows))} more</button>}
    </section></div>
  </>;
}
