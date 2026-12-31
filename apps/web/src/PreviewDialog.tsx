import { useEffect, useRef, useState } from 'react';
import { genreLabel } from '@sortwave/genre';
import type { Playlist, Split } from './db.ts';
import { playlistCount, songCount } from './format.ts';
import { isGuess, type Song } from './library.ts';
import { matchEarlier } from './split.ts';
import { useSessionState } from './useSessionState.ts';
import type { Writes } from './useWrites.ts';
import { withFreeNames, type NewPlaylist } from './writes.ts';

interface Props {
  /** The list that the songs come from: "liked" or a playlist ID. */
  place: string;
  name: string;
  /** A playlist for each picked genre. */
  plan: NewPlaylist[];
  links: Split[];
  songs: Song[];
  playlists: Playlist[];
  writes: Writes;
  /** Drops the genre of one playlist, by its splitKey. */
  onDrop: (splitKey: string) => void;
  onCreated: () => void;
  onClose: () => void;
}

interface Edits {
  /** Names the user typed, by splitKey. */
  names: Record<string, string>;
  leftOut: string[];
  /** Makes new playlists even when an earlier time made them before. */
  newCopies: boolean;
}
const NO_EDITS: Edits = { names: {}, leftOut: [], newCopies: false };

/** Shows the playlists to create with their songs, to change before anything goes to Spotify. */
export function PreviewDialog({ place, name, plan, links, songs, playlists, writes, onDrop, onCreated, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [edits, setEdits] = useSessionState(`preview ${place}`, NO_EDITS);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { if (!plan.length) dialog.current?.close(); }, [plan.length]);

  const byId = new Map(songs.map(s => [s.track.id, s]));
  const leftOut = new Set(edits.leftOut);
  const staying = (ids: string[]) => ids.filter(id => !leftOut.has(id));
  const earlier = matchEarlier(plan, links, playlists.filter(p => p.id !== place && writes.owns(p)), songs);
  const { create, update } = edits.newCopies ? { create: plan, update: [] } : earlier;
  const taken = playlists.map(p => p.name);
  const named = withFreeNames(create, taken).map(p => ({ ...p, name: edits.names[p.splitKey!] ?? p.name }));
  const creating = named.map(p => ({ ...p, trackIds: staying(p.trackIds) })).filter(p => p.trackIds.length);
  const finalNames = new Map(withFreeNames(creating, taken).map(p => [p.splitKey, p.name]));
  const updating = update.map(u => ({ ...u, trackIds: staying(u.trackIds) })).filter(u => u.trackIds.length);
  const nameless = creating.some(p => !p.name.trim());
  const ready = !nameless && creating.length + updating.length > 0 && !writes.busy && !writes.waiting;

  function toggle(id: string) {
    if (!leftOut.delete(id)) leftOut.add(id);
    setEdits({ ...edits, leftOut: [...leftOut] });
  }
  function drop(splitKey: string) {
    onDrop(splitKey);
    title.current?.focus();
  }
  function submit() {
    setEdits(NO_EDITS);
    onCreated();
    onClose();
    void writes.split({ create: creating, update: updating });
  }
  const songList = (ids: string[], of: string) => <SongList of={of} songs={ids.flatMap(id => byId.get(id) ?? [])} leftOut={leftOut} onToggle={toggle} />;

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="preview-title" className="preview-dialog">
    <h2 id="preview-title" ref={title} tabIndex={-1}>Preview playlists</h2>
    <p className="dim">New playlists are private. {name} keeps all its songs.</p>
    <div className="preview-list">
      {earlier.update.length > 0 && <label className="check"><input type="checkbox" checked={edits.newCopies} onChange={e => setEdits({ ...edits, newCopies: e.target.checked })} />
        <span>Make new copies of the {earlier.update.length > 1 ? playlistCount(earlier.update.length) : 'playlist'} you made before</span></label>}
      {named.map(({ splitKey, name: typed, trackIds }) => {
        const left = staying(trackIds).length;
        const final = finalNames.get(splitKey);
        return <section key={splitKey} className="planned">
          <div className="planned-head">
            <label><span className="sr-only">Playlist name</span><input value={typed} maxLength={100} onChange={e => setEdits({ ...edits, names: { ...edits.names, [splitKey!]: e.target.value } })} /></label>
            <button className="btn alt" aria-label={`Remove ${typed}`} onClick={() => drop(splitKey!)}>Remove</button>
          </div>
          {!typed.trim() ? <p className="small warn">Give this playlist a name.</p>
            : final && final !== typed.trim() && <p className="small dim">You already have a playlist with this name, so this one becomes {final}.</p>}
          {!left && <p className="small warn">No songs left, so this playlist is not created.</p>}
          {songList(trackIds, typed)}
        </section>;
      })}
      {update.map(({ splitKey, playlist, trackIds }) => <section key={splitKey} className="planned">
        <div className="planned-head">
          <div><b>{playlist.name}</b><span className="small dim">{trackIds.length ? 'You already have this playlist. It gets the songs it is missing.' : 'You already have this playlist, with all these songs.'}</span></div>
          <button className="btn alt" aria-label={`Remove ${playlist.name}`} onClick={() => drop(splitKey!)}>Remove</button>
        </div>
        {trackIds.length > 0 && songList(trackIds, playlist.name)}
      </section>)}
    </div>
    {!writes.allowed && <p className="dim">Spotify asks for your permission first.</p>}
    <div className="bar">
      <button className="btn" disabled={!ready} onClick={submit}>{buttonLabel(creating.length, updating.length)}</button>
      <button className="btn alt" onClick={() => dialog.current?.close()}>Cancel</button>
    </div>
  </dialog>;
}

function buttonLabel(create: number, update: number): string {
  if (update) return create ? `Create ${create} and update ${update}` : `Update ${playlistCount(update)}`;
  return create ? `Create ${playlistCount(create)}` : 'Nothing to create';
}

/** The songs of one playlist, folded until asked for. */
function SongList({ of, songs, leftOut, onToggle }: { of: string; songs: Song[]; leftOut: Set<string>; onToggle: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const out = songs.filter(s => leftOut.has(s.track.id)).length;
  return <details open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{songCount(songs.length - out)}{out > 0 && <span className="dim"> ({out} left out)</span>}<span className="sr-only"> in {of}</span></summary>
    {open && <ul>{songs.map(({ track, genre, source }) => {
      const isOut = leftOut.has(track.id);
      return <li key={track.id} data-out={isOut}>
        <span><b>{track.name}</b><span className="small dim">{track.artists.map(a => a.name).join(', ')}{genre && ` · ${genreLabel(genre)}${isGuess(source) ? ' (guess)' : ''}`}</span></span>
        <button className="btn alt" aria-label={`${isOut ? 'Put back' : 'Leave out'} ${track.name}`} onClick={() => onToggle(track.id)}>{isOut ? 'Put back' : 'Leave out'}</button>
      </li>;
    })}</ul>}
  </details>;
}
