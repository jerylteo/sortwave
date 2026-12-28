import { useMemo, useState, type CSSProperties } from 'react';
import { families, groupOf, OTHER } from '@sortwave/genre';
import { yearsLabel } from './charts/Years.tsx';
import type { Playlist } from './db.ts';
import { countryLabel, number, songCount } from './format.ts';
import { groupPick, keyOf, levelOf, pickLabel, samePick } from './genreTree.ts';
import { MakePlaylistDialog } from './MakePlaylistDialog.tsx';
import { countCountries, familyColor, FOLLOWED, NO_COUNTRY, NO_FILTERS, NO_GROUP, OWN, pickFamily, SOURCE_LABELS, yearsAdded, type Filters, type GenrePick, type Song } from './library.ts';
import type { Writes } from './useWrites.ts';

/** Periods of the added filter that count back from today. */
const PERIODS = { '30d': 'the last 30 days', '182d': 'the last 6 months', '365d': 'the last 12 months' };

interface Props { filters: Filters; songs: Song[]; /** The songs before the genre filter. */ forGenres: Song[]; /** The songs before the country filter. */ forCountries: Song[]; /** Every song, for the years they were added. */ all: Song[]; writes: Writes; playlists: Playlist[]; onChange: (next: Partial<Filters>) => void }

export function FilterBar({ filters, songs, forGenres, forCountries, all, writes, playlists, onChange }: Props) {
  const [making, setMaking] = useState(false);
  const { genre, years, country, place, added } = filters;
  const own = playlists.filter(p => writes.owns(p)), followed = playlists.filter(p => !writes.owns(p));
  const addedYears = useMemo(() => yearsAdded(all, place).map(y => y.id), [all, place]);
  const addedName = added && `Added in ${PERIODS[added as keyof typeof PERIODS] ?? added}`;
  const countries = countCountries(forCountries);
  const countryName = country && (country === NO_COUNTRY ? 'Country unknown' : countryLabel(country));
  const genreName = genre && pickLabel(genre);
  const { path, branches } = levelOf(forGenres, genre);
  const parent = path.at(-1);
  /** The first list holds families and groups. The second goes one step deeper. */
  const inList = genre && (genre.kind === 'genre' || genre.kind === 'exact' ? groupPick(groupOf(genre.id) ?? NO_GROUP) : genre);
  return <div className="filter-bar"><div className="wrap">
    <select aria-label="Where the song is" value={filters.place} onChange={e => onChange({ place: e.target.value })}>
      <option value="">Whole library</option><option value="liked">Liked songs</option>
      {own.length > 0 && <option value={OWN}>All my playlists</option>}
      {followed.length > 0 && <option value={FOLLOWED}>All playlists I follow</option>}
      {[{ label: 'My playlists', list: own }, { label: 'Playlists I follow', list: followed }].map(({ label, list }) => list.length > 0 && <optgroup key={label} label={label}>
        {list.map(p => <option key={p.id} value={p.id} disabled={p.unreadable}>{p.name}{p.unreadable ? ' (Spotify does not share its songs)' : ''}</option>)}
      </optgroup>)}
    </select>
    <select aria-label="Genre" value={inList ? `${inList.kind}|${inList.id}` : ''} onChange={e => {
      const [kind, id] = e.target.value.split('|');
      onChange({ genre: id ? { kind: kind as GenrePick['kind'], id } : null });
    }}>
      <option value="">Any genre</option>
      {families.map(f => <optgroup key={f.name} label={f.name}>
        <option value={`family|${f.name}`}>All of {f.name}</option>
        {f.groups.filter(g => g !== f.name).map(g => <option key={g} value={`group|${g}`}>{g}</option>)}
      </optgroup>)}
      <optgroup label="The rest"><option value={`group|${OTHER}`}>{OTHER}</option><option value={`group|${NO_GROUP}`}>{NO_GROUP}</option></optgroup>
    </select>
    {parent && <select aria-label="Subgenre" value={genre && !samePick(genre, parent) ? keyOf(genre) : ''}
      onChange={e => onChange({ genre: branches.find(b => keyOf(b.pick) === e.target.value)?.pick ?? parent })}>
      <option value="">Any subgenre</option>
      {branches.map(b => <option key={keyOf(b.pick)} value={keyOf(b.pick)}>{pickLabel(b.pick)} ({number(b.songs.length)})</option>)}
    </select>}
    {(countries.known.length > 0 || country) && <select aria-label="Where the artist is from" value={country} onChange={e => onChange({ country: e.target.value })}>
      <option value="">Any country</option>
      {country && country !== NO_COUNTRY && !countries.known.some(c => c.id === country) && <option value={country}>{countryName} (0)</option>}
      {countries.known.map(({ id, count }) => <option key={id} value={id}>{countryLabel(id)} ({number(count)})</option>)}
      <option value={NO_COUNTRY}>Country unknown ({number(countries.unknown)})</option>
    </select>}
    <select aria-label="How the genre was found" value={filters.source} onChange={e => onChange({ source: e.target.value })}>
      <option value="">Any source</option><option value="guess">All guessed genres</option>
      {Object.entries(SOURCE_LABELS).map(([source, label]) => <option key={source} value={source}>{label}</option>)}
    </select>
    <select aria-label="When the song was added" value={added} onChange={e => onChange({ added: e.target.value })}>
      <option value="">Added any time</option>
      {Object.entries(PERIODS).map(([period, label]) => <option key={period} value={period}>Added in {label}</option>)}
      {added && !(added in PERIODS) && !addedYears.includes(added) && <option value={added}>{addedName}</option>}
      {addedYears.map(year => <option key={year} value={year}>Added in {year}</option>)}
    </select>
    {genre && <Chip name={genreName!} color={familyColor(pickFamily(genre))} onRemove={() => onChange({ genre: null })} />}
    {country && <Chip name={countryName} onRemove={() => onChange({ country: '' })} />}
    {added && <Chip name={addedName} onRemove={() => onChange({ added: '' })} />}
    {years && <Chip name={yearsLabel(years)} onRemove={() => onChange({ years: null })} />}
    {filters.text.trim() && <Chip name={`Search: ${filters.text.trim()}`} onRemove={() => onChange({ text: '' })} />}
    <strong className="filter-count" role="status">{songCount(songs.length)}</strong>
    {Object.values(filters).some(Boolean) && <button className="link" onClick={() => onChange(NO_FILTERS)}>Clear filters</button>}
    <button className="btn" disabled={!songs.length || writes.busy} onClick={() => setMaking(true)}>Make a playlist</button>
    {making && <MakePlaylistDialog songs={songs} suggestion={[genreName, countryName, addedName, years && yearsLabel(years), filters.text.trim()].filter(Boolean).join(', ')} writes={writes} onClose={() => setMaking(false)} />}
  </div></div>;
}

function Chip({ name, color, onRemove }: { name: string; color?: string; onRemove: () => void }) {
  return <button className="chip" aria-label={`Remove the filter ${name}`} onClick={onRemove} style={{ '--c': color ?? 'var(--ice)' } as CSSProperties}>
    {color && <i className="swatch" />}{name}<span aria-hidden="true">×</span>
  </button>;
}
