import { useEffect, useRef, useState } from 'react';
import { allGenres, genreLabel, matchGenre, suggestGenres } from '@sortwave/genre';
import { songCount } from './format.ts';
import { useGenres } from './GenreChanges.tsx';
import type { Song } from './library.ts';

export function GenreDialog({ song, onClose }: { song: Song; onClose: () => void }) {
  const genres = useGenres();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(song.genre ? genreLabel(song.genre) : '');
  const [wrong, setWrong] = useState<{ suggestions: string[] } | null>(null);
  const [all, setAll] = useState(false);
  const others = genres.others(song.track);
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function save() {
    const genre = matchGenre(value);
    if (!genre) return setWrong({ suggestions: suggestGenres(value) });
    await genres.set([song.track, ...(all ? others.map(s => s.track) : [])], genre);
    onClose();
  }
  function take(genre: string) {
    setValue(genreLabel(genre));
    setWrong(null);
    input.current?.focus();
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="genre-title">
    <form action={save}>
      <h2 id="genre-title">Genre of {song.track.name}</h2>
      <label>Genre
        <input ref={input} list="genre-list" value={value} onChange={e => { setValue(e.target.value); setWrong(null); }} onFocus={e => e.target.select()} aria-describedby="genre-error" /></label>
      <datalist id="genre-list">{allGenres.map(g => <option key={g} value={genreLabel(g)} />)}</datalist>
      <p id="genre-error" className="warn" role="alert" hidden={!wrong}>{wrong?.suggestions.length ? 'Sortwave does not know this genre. Did you mean one of these?' : 'Sortwave does not know this genre. Try another word.'}</p>
      {!!wrong?.suggestions.length && <div className="bar start">{wrong.suggestions.map(g => <button key={g} type="button" className="btn alt" onClick={() => take(g)}>{genreLabel(g)}</button>)}</div>}
      {others.length > 0 && <label className="check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />
        <span>Also set it for {songCount(others.length)} by {song.track.artists[0]!.name} with a guess or no genre</span></label>}
      <div className="bar">
        <button className="btn">Save</button>
        {song.source === 'you' && <button className="btn alt" type="button" onClick={() => genres.set([song.track], null).then(onClose)}>Undo my change</button>}
        <button className="btn alt" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </dialog>;
}
