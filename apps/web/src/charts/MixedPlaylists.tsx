import { useState, type CSSProperties } from 'react';
import { families } from '@sortwave/genre';
import type { Playlist } from '../db.ts';
import { percent, songCount, tip } from '../format.ts';
import { countBy, familyColor, familyName, isFaded, mixOf, REST, wasAdded, type GenrePick, type Song } from '../library.ts';

const FIRST_SHOWN = 10;

interface Props { playlists: Playlist[]; songs: Song[]; /** The added filter, for the date added to each playlist. */ added: string; picked: GenrePick | null; onOpen: (playlistId: string) => void }

/** Playlists as strips of family colours, the most mixed one first. */
export function MixedPlaylists({ playlists, songs, added, picked, onOpen }: Props) {
  const [all, setAll] = useState(false);
  const rows = playlists
    .map(playlist => {
      const inside = songs.filter(s => s.playlistIds.includes(playlist.id) && (!added || wasAdded(s, added, playlist.id)));
      return { playlist, inside, mix: mixOf(inside) };
    })
    .filter(r => r.inside.length)
    .sort((a, b) => (a.mix?.share ?? 2) - (b.mix?.share ?? 2));
  if (!rows.length) return <p className="dim">No playlist holds songs that match these filters.</p>;
  return <>
    <div>{rows.slice(0, all ? undefined : FIRST_SHOWN).map(({ playlist, inside, mix }) =>
      <button key={playlist.id} className="tape" onClick={() => onOpen(playlist.id)}>
        <b>{playlist.name}</b>
        <Strip songs={inside} picked={picked} />
        <span className="dim">{mix ? `${percent(mix.share, 1)} ${mix.top}` : 'No genres'}, {songCount(inside.length)}</span>
      </button>)}</div>
    {rows.length > FIRST_SHOWN && <button className="btn alt" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length} playlists`}</button>}
  </>;
}

export function Strip({ songs, picked = null }: { songs: Song[]; picked?: GenrePick | null }) {
  const counts = new Map(countBy(songs, familyName).map(c => [c.id, c.count]));
  const rest = songs.length - [...counts.values()].reduce((a, b) => a + b, 0);
  const parts = [...families.flatMap(f => counts.has(f.name) ? [{ family: f.name as string | null, count: counts.get(f.name)! }] : []), ...(rest ? [{ family: null, count: rest }] : [])];
  return <span className="strip">{parts.map(({ family, count }) =>
    <i key={family} data-faded={isFaded(picked, { family })} style={{ '--c': familyColor(family), '--n': count } as CSSProperties}
      data-tip={tip(songCount(count), family ?? REST, percent(count, songs.length))} />)}</span>;
}

export function FamilyLegend() {
  return <div className="legend">{[...families.map(f => f.name), null].map(family =>
    <span key={family}><i className="swatch" style={{ '--c': familyColor(family) } as CSSProperties} />{family ?? REST}</span>)}</div>;
}
