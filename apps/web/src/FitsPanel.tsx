import { useMemo, useState } from 'react';
import type { Playlist } from './db.ts';
import { songsThatFit } from './fits.ts';
import { songCount } from './format.ts';
import type { Song } from './library.ts';
import { SongTable } from './SongTable.tsx';
import type { Writes } from './useWrites.ts';

const ROWS = 10;

/** Songs from the library that suit a playlist and are not in it. */
export function FitsPanel({ playlist, songs, writes }: { playlist: Playlist; songs: Song[]; writes: Writes }) {
  const [rows, setRows] = useState(ROWS);
  const fits = useMemo(() => songsThatFit(songs, playlist.id), [songs, playlist.id]);
  if (!fits.length) return null;
  const shown = fits.slice(0, rows);
  const add = (list: Song[]) => writes.file([{ playlist, trackIds: list.map(s => s.track.id) }]);
  return <details className="panel fits">
    <summary>{songCount(fits.length)} from your library would fit {playlist.name}</summary>
    <div className="bar">
      <p className="dim">These share its genres and artists, best match first.</p>
      <button className="btn" disabled={writes.busy} onClick={() => add(shown)}>{writes.allowed ? `Add these ${shown.length}` : `Allow and add these ${shown.length}`}</button>
    </div>
    <SongTable songs={shown} extra={song => <button className="btn" disabled={writes.busy} aria-label={`Add ${song.track.name}`} onClick={() => add([song])}>Add</button>} />
    {fits.length > rows && <button className="btn alt" onClick={() => setRows(rows + ROWS)}>Show more</button>}
  </details>;
}
