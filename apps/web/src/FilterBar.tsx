import { useState, type CSSProperties } from 'react';
import { families, groupOf, OTHER } from '@sortwave/genre';
import { yearsLabel } from './charts/Years.tsx';
import type { Playlist } from './db.ts';
import { number, songCount } from './format.ts';
import { keyOf, levelOf, pickLabel, samePick } from './genreTree.ts';
import { MakePlaylistDialog } from './MakePlaylistDialog.tsx';
import { familyColor, NO_FILTERS, NO_GROUP, pickFamily, SOURCE_LABELS, type Filters, type GenrePick, type Song } from './library.ts';
import type { Writes } from './useWrites.ts';

interface Props { filters: Filters; songs: Song[]; /** The songs before the genre filter. */ forGenres: Song[]; writes: Writes; playlists: Playlist[]; onChange: (next: Partial<Filters>) => void }

export function FilterBar({ filters, songs, forGenres, writes, playlists, onChange }: Props) {
  const [making, setMaking] = useState(false);
  const { genre, years } = filters;
  const genreName = genre && pickLabel(genre);
  const { path, branches } = levelOf(forGenres, genre);
  const parent = path.at(-1);
  /** The first list holds families and groups. The second goes one step deeper. */
  const inList = genre && (genre.kind === 'genre' || genre.kind === 'exact' ? { kind: 'group', id: groupOf(genre.id) } : genre);
  return <div className="filter-bar"><div className="wrap">
    <select aria-label="Where the song is" value={filters.place} onChange={e => onChange({ place: e.target.value })}>
      <option value="">Whole library</option><option value="liked">Liked songs</option>
      {playlists.map(p => <option key={p.id} value={p.id} disabled={p.unreadable}>{p.name}{p.unreadable ? ' (Spotify does not share its songs)' : ''}</option>)}
    </select>
    <select aria-label="Genre" value={inList ? `${inList.kind}|${inList.id}` : ''} onChange={e => {
      const [kind, id] = e.target.value.split('|');
      onChange({ genre: id ? { kind: kind as GenrePick['kind'], id } : null });
    }}>
      <option value="">Any genre</option>
      {families.map(f => <optgroup key={f.name} label={f.name}>
        <option value={`family|${f.name}`}>All of {f.name}</option>
        {f.groups.map(g => <option key={g} value={`group|${g}`}>{g}</option>)}
      </optgroup>)}
      <optgroup label="The rest"><option value={`group|${OTHER}`}>{OTHER}</option><option value={`group|${NO_GROUP}`}>{NO_GROUP}</option></optgroup>
    </select>
    {parent && <select aria-label="Subgenre" value={genre && !samePick(genre, parent) ? keyOf(genre) : ''}
      onChange={e => onChange({ genre: branches.find(b => keyOf(b.pick) === e.target.value)?.pick ?? parent })}>
      <option value="">Everything in {pickLabel(parent)}</option>
      {branches.map(b => <option key={keyOf(b.pick)} value={keyOf(b.pick)}>{pickLabel(b.pick)} ({number(b.songs.length)})</option>)}
    </select>}
    <select aria-label="How the genre was found" value={filters.source} onChange={e => onChange({ source: e.target.value })}>
      <option value="">Any genre source</option><option value="guess">All guessed genres</option>
      {Object.entries(SOURCE_LABELS).map(([source, label]) => <option key={source} value={source}>{label}</option>)}
    </select>
    {genre && <Chip name={genreName!} color={familyColor(pickFamily(genre))} onRemove={() => onChange({ genre: null })} />}
    {years && <Chip name={yearsLabel(years)} onRemove={() => onChange({ years: null })} />}
    <strong className="filter-count" role="status">{songCount(songs.length)}</strong>
    {Object.values(filters).some(Boolean) && <button className="link" onClick={() => onChange(NO_FILTERS)}>Clear filters</button>}
    <button className="btn" disabled={!songs.length || writes.busy} onClick={() => setMaking(true)}>Make a playlist</button>
    {making && <MakePlaylistDialog songs={songs} suggestion={[genreName, years && yearsLabel(years)].filter(Boolean).join(', ')} writes={writes} onClose={() => setMaking(false)} />}
  </div></div>;
}

function Chip({ name, color, onRemove }: { name: string; color?: string; onRemove: () => void }) {
  return <button className="chip" aria-label={`Remove the filter ${name}`} onClick={onRemove} style={{ '--c': color ?? 'var(--ice)' } as CSSProperties}>
    {color && <i className="swatch" />}{name}<span aria-hidden="true">×</span>
  </button>;
}
