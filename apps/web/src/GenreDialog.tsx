import { useEffect, useRef, useState } from 'react';
import { allGenres, genreLabel } from '@sortwave/genre';
import { db, overrideKey } from './db.ts';
import type { Song } from './library.ts';

export const setGenre = (song: Song, genre: string) => db.overrides.put({ key: overrideKey(song.track), genre });

export function GenreDialog({ song, onClose }: { song: Song; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(song.genre ? genreLabel(song.genre) : '');
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function save() {
    const genre = allGenres.find(g => g === value.trim().toLowerCase());
    if (!genre) return setError('Pick a genre from the list.');
    await setGenre(song, genre);
    onClose();
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="genre-title">
    <form action={save}>
      <h2 id="genre-title">Genre of {song.track.name}</h2>
      <label>Genre
        <input list="genre-list" value={value} onChange={e => { setValue(e.target.value); setError(''); }} onFocus={e => e.target.select()} aria-describedby="genre-error" /></label>
      <datalist id="genre-list">{allGenres.map(g => <option key={g} value={genreLabel(g)} />)}</datalist>
      <p id="genre-error" className="warn" role="alert" hidden={!error}>{error}</p>
      <div className="bar">
        <button className="btn">Save</button>
        {song.source === 'you' && <button className="btn alt" type="button" onClick={() => db.overrides.delete(overrideKey(song.track)).then(onClose)}>Undo my change</button>}
        <button className="btn alt" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </dialog>;
}
