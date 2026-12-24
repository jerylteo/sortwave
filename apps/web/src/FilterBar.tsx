import type { CSSProperties } from 'react';
import { families, genreLabel, OTHER } from '@sortwave/genre';
import { yearsLabel } from './charts/Years.tsx';
import type { Playlist } from './db.ts';
import { songCount } from './format.ts';
import { familyColor, NO_FILTERS, NO_GROUP, pickFamily, SOURCE_LABELS, type Filters, type GenrePick } from './library.ts';

interface Props { filters: Filters; count: number; playlists: Playlist[]; onChange: (next: Partial<Filters>) => void }

export function FilterBar({ filters, count, playlists, onChange }: Props) {
  const { genre, years } = filters;
  return <div className="filter-bar"><div className="wrap">
    <select aria-label="Where the song is" value={filters.place} onChange={e => onChange({ place: e.target.value })}>
      <option value="">Whole library</option><option value="liked">Liked songs</option>
      {playlists.map(p => <option key={p.id} value={p.id} disabled={p.unreadable}>{p.name}{p.unreadable ? ' (Spotify does not share its songs)' : ''}</option>)}
    </select>
    <select aria-label="Genre" value={genre && genre.kind !== 'genre' ? `${genre.kind}|${genre.id}` : ''} onChange={e => {
      const [kind, id] = e.target.value.split('|');
      onChange({ genre: id ? { kind: kind as GenrePick['kind'], id } : null });
    }}>
      <option value="">{genre?.kind === 'genre' ? 'One exact genre' : 'Any genre'}</option>
      {families.map(f => <optgroup key={f.name} label={f.name}>
        <option value={`family|${f.name}`}>All of {f.name}</option>
        {f.groups.map(g => <option key={g} value={`group|${g}`}>{g}</option>)}
      </optgroup>)}
      <optgroup label="The rest"><option value={`group|${OTHER}`}>{OTHER}</option><option value={`group|${NO_GROUP}`}>{NO_GROUP}</option></optgroup>
    </select>
    <select aria-label="How the genre was found" value={filters.source} onChange={e => onChange({ source: e.target.value })}>
      <option value="">Any genre source</option><option value="guess">All guessed genres</option>
      {Object.entries(SOURCE_LABELS).map(([source, label]) => <option key={source} value={source}>{label}</option>)}
    </select>
    {genre && <Chip name={genre.kind === 'genre' ? genreLabel(genre.id) : genre.id} color={familyColor(pickFamily(genre))} onRemove={() => onChange({ genre: null })} />}
    {years && <Chip name={yearsLabel(years)} onRemove={() => onChange({ years: null })} />}
    <strong className="filter-count" role="status">{songCount(count)}</strong>
    {Object.values(filters).some(Boolean) && <button className="link" onClick={() => onChange(NO_FILTERS)}>Clear filters</button>}
  </div></div>;
}

function Chip({ name, color, onRemove }: { name: string; color?: string; onRemove: () => void }) {
  return <button className="chip" aria-label={`Remove the filter ${name}`} onClick={onRemove} style={{ '--c': color ?? 'var(--ice)' } as CSSProperties}>
    {color && <i className="swatch" />}{name}<span aria-hidden="true">×</span>
  </button>;
}
