import { useEffect, useRef, useState } from 'react';
import type { Playlist } from './db.ts';
import { number, playlistCount } from './format.ts';
import { isCounted } from './lists.ts';

interface Props {
  playlists: Playlist[];
  userId: string | undefined;
  /** A refresh or a change is running. */
  busy: boolean;
  onSave: (counted: Map<string, boolean>) => void;
  onClose: () => void;
}

/** Picks which playlists count in Sortwave. Nothing changes in Spotify. */
export function ChoosePlaylistsDialog({ playlists, userId, busy, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState(() => new Set(playlists.filter(p => isCounted(p, userId)).map(p => p.id)));
  const [text, setText] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);

  const search = text.trim().toLowerCase();
  const found = playlists.filter(p => p.name.toLowerCase().includes(search)).sort((a, b) => a.name.localeCompare(b.name));
  const groups = [
    { title: 'My playlists', all: playlists.filter(p => p.ownerId === userId), shown: found.filter(p => p.ownerId === userId) },
    { title: 'Playlists I follow', all: playlists.filter(p => p.ownerId !== userId), shown: found.filter(p => p.ownerId !== userId) },
  ];

  function set(list: Playlist[], on: boolean) {
    const next = new Set(picked);
    for (const { id } of list) if (on) next.add(id); else next.delete(id);
    setPicked(next);
  }
  function save() {
    onClose();
    onSave(new Map(playlists.map(p => [p.id, picked.has(p.id)])));
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="choose-title" className="choose">
    <form action={save}>
      <h2 id="choose-title">Choose playlists</h2>
      <p>Only the playlists you tick count in Sortwave. Nothing changes in Spotify. Your liked songs always count. You can still filter by a playlist you follow without ticking it.</p>
      <input type="search" aria-label="Search playlists" placeholder="Search by name" value={text} onChange={e => setText(e.target.value)} />
      <div className="choose-list">{groups.filter(g => g.shown.length).map(({ title, all, shown }) => <fieldset key={title}>
        <legend>{title} <span className="dim">{number(all.filter(p => picked.has(p.id)).length)} of {number(all.length)}</span></legend>
        <div className="bar start">
          <button type="button" className="link" onClick={() => set(shown, true)}>Tick all{search && ' found'}<span className="sr-only">: {title}</span></button>
          <button type="button" className="link" onClick={() => set(shown, false)}>Untick all{search && ' found'}<span className="sr-only">: {title}</span></button>
        </div>
        {shown.map(p => <label key={p.id} className="check">
          <input type="checkbox" checked={picked.has(p.id)} onChange={e => set([p], e.target.checked)} />
          <span>{p.name}{p.unreadable && <span className="small dim">Spotify does not share its songs</span>}</span><span className="dim count">{number(p.total)}</span>
        </label>)}
      </fieldset>)}
        {!found.length && <p>No playlists match.</p>}</div>
      <div className="bar">
        <button className="btn" disabled={busy}>{busy ? 'Wait for the refresh' : `Use ${playlistCount(picked.size)}`}</button>
        <button className="btn alt" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </dialog>;
}
