import { useMemo, useRef } from 'react';
import { GenreRecord } from './charts/GenreRecord.tsx';
import { FamilyLegend, MixedPlaylists } from './charts/MixedPlaylists.tsx';
import { Sources } from './charts/Sources.tsx';
import { Towers } from './charts/Towers.tsx';
import { Years } from './charts/Years.tsx';
import type { PageProps } from './Dashboard.tsx';
import { FilterBar } from './FilterBar.tsx';
import { number, songCount } from './format.ts';
import { samePick } from './genreTree.ts';
import { countBy, familyName, filterSongs, FOLLOWED, NO_GROUP, OWN, type Filters, type GenrePick, type Song } from './library.ts';

export function MixPage({ songs, playlists, filters, onChange, moving, notices, writes }: PageProps) {
  const text = useRef<HTMLDivElement>(null);
  /** Each chart leaves out its own filter and follows the others. */
  const { shown, forGenres, forCountries, forSources, forYears, forPlaylists } = useMemo(() => ({
    shown: filterSongs(songs, filters),
    forGenres: filterSongs(songs, filters, 'genre'),
    forCountries: filterSongs(songs, filters, 'country'),
    forSources: filterSongs(songs, filters, 'source'),
    forYears: filterSongs(songs, filters, 'years'),
    forPlaylists: filterSongs(songs, filters, 'place', 'genre', 'added'),
  }), [songs, filters]);
  const known = forGenres.filter(s => s.group).length;
  const { genre, source } = filters;
  const pickGenre = (pick: GenrePick | null) => onChange({ genre: samePick(genre, pick) ? null : pick });

  function openLibrary(next: Partial<Filters>) {
    onChange(next);
    location.hash = 'library';
  }

  return <>
    <section className="hero">
      <div className="wrap"><div className="hero-text" ref={text}>
        <h1>{headline(forGenres, filters, playlists.find(p => p.id === filters.place)?.name)}</h1>
        <p>{number(known)} of {songCount(forGenres.length)} have a genre to sort by. {known < forGenres.length &&
          <button className="link" onClick={() => openLibrary({ genre: { kind: 'group', id: NO_GROUP } })}>Sort out the other {number(forGenres.length - known)}</button>}</p>
        {notices}
      </div></div>
      <Towers songs={forGenres} picked={genre} onPick={pickGenre} text={text} />
    </section>
    <FilterBar filters={filters} songs={shown} forGenres={forGenres} forCountries={forCountries} all={songs} writes={writes} playlists={playlists} onChange={onChange} />
    <div className="wrap grid">
      <section className="panel wide">
        <header><h2>Every genre on one record</h2><p className="dim">Main genres in the middle, their subgenres towards the edge. Pick a genre in the list to see its subgenres. Drag the record to spin it.</p></header>
        <GenreRecord songs={forGenres} picked={genre} moving={moving} onPick={pickGenre} />
      </section>
      <section className="panel narrow-panel">
        <header><h2>How sure is each genre?</h2><p className="dim">Striped bars are guesses. Check those before you build a playlist on them.</p></header>
        <Sources songs={forSources} picked={source} onPick={s => onChange({ source: s === source ? '' : s })} />
        <button className="btn alt" onClick={() => openLibrary({ source: 'guess' })}>Check the guesses</button>
      </section>
      <section className="panel full">
        <header><h2>When your songs came out</h2><p className="dim">The release year of the album on Spotify. Drag across the years to filter everything on the page.</p></header>
        <FamilyLegend />
        <Years songs={forYears} all={songs} picked={filters.years} onPick={years => onChange({ years })} />
      </section>
      <section className="panel full">
        <header><h2>Which playlists are mixed up?</h2><p className="dim">Most mixed first. The percentage is the biggest main genre's share of the songs that have a genre. Open a playlist to split it.</p></header>
        <MixedPlaylists playlists={playlists} songs={forPlaylists} added={filters.added} picked={genre} onOpen={id => { location.hash = `playlists/${id}`; }} />
      </section>
    </div>
  </>;
}

export function headline(songs: Song[], filters: Filters, playlist?: string): string {
  const groups = countBy(songs, familyName);
  const best = groups.filter(g => g.count === groups[0]!.count).map(g => g.id);
  if (!best.length) return 'No genres in this selection';
  const places: Record<string, string> = { liked: 'in your liked songs', [OWN]: 'in your own playlists', [FOLLOWED]: 'in the playlists you follow' };
  const place = filters.source || filters.country || filters.added || filters.years || filters.text ? 'in this selection' : playlist ? `in ${playlist}` : places[filters.place] ?? 'in your library';
  if (best.length === 1) return `${best[0]} is the biggest genre ${place}`;
  return best.length === 2 ? `${best.join(' and ')} tie for biggest genre ${place}` : `${best.length} genres tie for biggest ${place}`;
}
