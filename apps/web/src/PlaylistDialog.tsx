import { useEffect, useRef, useState } from 'react';
import type { Playlist } from './db.ts';
import type { Writes } from './useWrites.ts';

interface Props { action: 'rename' | 'remove'; playlist: Playlist; writes: Writes; onClose: () => void }

export function PlaylistDialog({ action, playlist, writes, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(playlist.name);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const own = writes.owns(playlist);

  function submit() {
    if (!writes.allowed) return void writes.allow();
    if (action === 'rename' && !name.trim()) return;
    onClose();
    scrollTo(0, 0); // the result shows at the top
    if (action === 'remove') void writes.remove(playlist);
    else if (name.trim() !== playlist.name) void writes.rename(playlist, name.trim());
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="playlist-dialog-title">
    <form action={submit}>
      <h2 id="playlist-dialog-title">{action === 'rename' ? 'Rename' : 'Remove'} {playlist.name}</h2>
      {action === 'rename'
        ? <label>Name<input value={name} maxLength={100} required onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} /></label>
        : <p>{own ? 'This deletes the playlist from your Spotify library.' : 'This removes the playlist from your Spotify library. Its owner keeps it.'} Your liked songs and other playlists don't change. You can undo it until you reload or close Sortwave.</p>}
      {!writes.allowed && <p className="dim">Spotify asks for your permission first. Then you come back here and choose this again.</p>}
      <div className="bar">
        <button className="btn">{!writes.allowed ? 'Allow in Spotify' : action === 'rename' ? 'Rename' : 'Remove playlist'}</button>
        <button className="btn alt" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </dialog>;
}
