import { useEffect, useRef, useState } from 'react';
import { number, songCount } from './format.ts';
import { isGuess, type Song } from './library.ts';
import type { Writes } from './useWrites.ts';

interface Props { songs: Song[]; suggestion: string; writes: Writes; onClose: () => void }

export function MakePlaylistDialog({ songs, suggestion, writes, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(suggestion || 'My mix');
  const guesses = songs.filter(s => isGuess(s.source)).length;
  useEffect(() => { dialog.current?.showModal(); }, []);

  function create() {
    if (!name.trim()) return;
    onClose();
    scrollTo(0, 0); // the progress shows at the top
    void writes.create([{ name, trackIds: songs.map(s => s.track.id) }]);
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="make-title">
    <form action={create}>
      <h2 id="make-title">Make a playlist</h2>
      <p>{songCount(songs.length)} from your current filters go into a new private playlist.{guesses > 0 && ` ${number(guesses)} of them ${guesses === 1 ? 'has' : 'have'} a guessed genre.`}</p>
      <label>Name<input value={name} maxLength={100} required onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} /></label>
      {!writes.allowed && <p className="dim">Spotify asks for your permission first. Then you come back here.</p>}
      <div className="bar"><button className="btn">Create playlist</button><button className="btn alt" type="button" onClick={onClose}>Cancel</button></div>
    </form>
  </dialog>;
}
