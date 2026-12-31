import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Strip } from './charts/MixedPlaylists.tsx';
import { db, type Playlist, type Split } from './db.ts';
import type { PageProps } from './Dashboard.tsx';
import { number, playlistCount, songCount } from './format.ts';
import { canOpen, keyOf, pickLabel, samePick } from './genreTree.ts';
import { addedAt, familyColor, filterSongs, newestFirst, NO_FILTERS, pickFamily, type GenrePick, type Song } from './library.ts';
import { PlaylistDialog } from './PlaylistDialog.tsx';
import { PreviewDialog } from './PreviewDialog.tsx';
import { FitsPanel } from './FitsPanel.tsx';
import { SongTable } from './SongTable.tsx';
import { cardKey, cardsOf, isWithin, NOT_SORTED, planSplit, songsIn, songsOf, togglePick, type Pick } from './split.ts';
import { useSessionState } from './useSessionState.ts';
import type { Writes } from './useWrites.ts';

const LIGHTS = 12;
const LIKED = 'liked';
const ROWS = 100;

const lastAdded = ({ id, songs }: { id: string; songs: Song[] }) => songs[0] ? addedAt(songs[0], id) : '';

export function PlaylistsPage({ songs, playlists, everyPlaylist, notices, writes, detail, onChoosePlaylists }: PageProps) {
  const sources = useMemo(() => [
    { id: LIKED, name: 'Liked songs', playlist: null, songs: newestFirst(songs.filter(s => s.liked), LIKED) },
    // Spotify does not say when a playlist changed, so the last added song stands for it.
    ...playlists.map(p => ({ id: p.id, name: p.name, playlist: p, songs: newestFirst(songs.filter(s => s.playlistIds.includes(p.id)), p.id) }))
      .sort((a, b) => Number(writes.owns(b.playlist)) - Number(writes.owns(a.playlist)) || lastAdded(b).localeCompare(lastAdded(a)) || a.name.localeCompare(b.name)),
  ], [songs, playlists]);
  const source = sources.find(s => s.id === detail) ?? sources.find(s => s.songs.length) ?? sources[0]!;
  const [dialog, setDialog] = useState<'rename' | 'remove' | null>(null);

  return <>
    <section className="short-hero"><div className="wrap"><div className="hero-text">
      <h1>Untangle your playlists</h1><p>Pick genres to see their songs, or turn them into new private playlists. The original stays as it is.</p>{notices}
    </div></div><div id="horizon" /></section>
    <div className="wrap split-page">
      <nav className="panel playlist-list" aria-label="Playlists">
        <button className="btn alt" onClick={onChoosePlaylists}>Choose playlists</button>
        {sources.map(s =>
        <a key={s.id} href={`#playlists/${s.id}`} aria-current={s === source ? 'true' : undefined}>
          <span className="bar"><span><b>{s.name}</b>{s.playlist && !writes.owns(s.playlist) && <span className="small dim">You follow this</span>}</span><span className="dim count">{number(s.songs.length)}</span></span><Strip songs={s.songs} />
        </a>)}</nav>
      <div className="playlist-detail">
        {source.playlist && <div className="bar start">
          {writes.owns(source.playlist) && <button className="btn alt" disabled={writes.busy} onClick={() => setDialog('rename')}>Rename</button>}
          {writes.counts(source.playlist)
            ? <button className="btn alt" disabled={writes.busy} onClick={() => writes.choose(new Map([[source.id, false]]))}>Remove from Sortwave</button>
            : <button className="btn alt" disabled={writes.busy} onClick={() => writes.choose(new Map([[source.id, true]]))}>Add to Sortwave</button>}
          <button className="btn alt" disabled={writes.busy} onClick={() => setDialog('remove')}>{writes.owns(source.playlist) ? 'Delete from Spotify' : 'Unfollow in Spotify'}</button>
        </div>}
        {source.playlist && writes.owns(source.playlist) && <FitsPanel key={`fits ${source.id}`} playlist={source.playlist} songs={songs} writes={writes} />}
        {source.songs.length ? <GenreDesk key={source.id} place={source.id} name={source.name} songs={source.songs} playlists={everyPlaylist} writes={writes} />
          : <section className="panel"><h2>{source.name}</h2><p>{source.playlist?.unreadable ? 'Spotify does not let Sortwave read the songs of this playlist.' : 'There are no songs here.'}</p></section>}
      </div>
      {dialog && source.playlist && <PlaylistDialog action={dialog} playlist={source.playlist} writes={writes} onClose={() => setDialog(null)} />}
    </div>
  </>;
}

const NO_LINKS: Split[] = [];
const nameOf = (pick: Pick) => pick ? pickLabel(pick) : NOT_SORTED;
const NAMED = 3;
const namesOf = (picked: Pick[]) => picked.length > NAMED ? `${picked.length} genres` : picked.map(nameOf).join(', ').replace(/, (?=[^,]*$)/, ' and ');

const NOTHING_PICKED: { picked: Pick[] } = { picked: [] };

/** The songs of a playlist by genre. Picked genres filter the list, and can become playlists. */
function GenreDesk({ place, name, songs, playlists, writes }: { place: string; name: string; songs: Song[]; playlists: Playlist[]; writes: Writes }) {
  const [stored, setStored] = useSessionState(`genres ${place}`, NOTHING_PICKED);
  const links = useLiveQuery(() => db.splits.toArray(), []) ?? NO_LINKS;
  /** The genres the user went into, the current one last. */
  const [trail, setTrail] = useState<GenrePick[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const levelTitle = useRef<HTMLHeadingElement>(null);
  const listTitle = useRef<HTMLHeadingElement>(null);
  const here = trail.at(-1) ?? null;
  const cards = useMemo(() => cardsOf(songs, here), [songs, here]);
  // A picked genre can lose its songs when their genre changes.
  const picked = useMemo(() => stored.picked.filter(pick => songsOf(songs, pick).length), [songs, stored.picked]);
  const plan = useMemo(() => planSplit({ id: place, name }, songs, picked), [place, name, songs, picked]);
  const shown = picked.filter(pick => cards.some(c => isWithin(pick, c.pick)));
  const elsewhere = picked.filter(pick => !shown.includes(pick));
  const listed = useMemo(() => shown.length ? songsIn(shown, songs) : here ? songsOf(songs, here) : songs, [songs, here, picked]);
  const biggest = Math.max(1, ...cards.map(c => c.songs.length));

  function goTo(next: GenrePick[]) {
    setTrail(next);
    requestAnimationFrame(() => {
      levelTitle.current?.focus({ preventScroll: true });
      levelTitle.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function clear() {
    setStored(NOTHING_PICKED);
    // The button goes away, so keep keyboard users in the same place.
    listTitle.current?.focus({ preventScroll: true });
  }

  return <section className="panel" aria-labelledby="desk-title">
    <header><h2 id="desk-title">Manage {name}</h2><p className="dim">{songCount(songs.length)}</p></header>
    {here && <div className="bar start level-bar">
      <button className="btn alt" onClick={() => goTo(trail.slice(0, -1))}><span aria-hidden="true">‹&nbsp;</span>Back</button>
      <h3 ref={levelTitle} tabIndex={-1}><button className="link" onClick={() => goTo([])}>All genres</button>
        {trail.map((step, i) => <span key={keyOf(step)}><span aria-hidden="true"> › </span>
          {step === here ? pickLabel(step) : <button className="link" onClick={() => goTo(trail.slice(0, i + 1))}>{pickLabel(step)}</button>}</span>)}</h3>
    </div>}
    <div className="desk">{cards.map(({ pick, songs: inside }) => {
      const on = picked.some(p => samePick(p, pick));
      const below = on ? 0 : picked.filter(p => isWithin(p, pick)).length;
      return <div key={cardKey(pick)} className="channel" data-picked={on || (below > 0 && 'some')}
        style={{ '--c': familyColor(pick && pickFamily(pick)), '--lights': Math.ceil(inside.length / biggest * LIGHTS) } as CSSProperties}>
        <span className="channel-count" aria-hidden="true">{number(inside.length)}</span>
        <span className="channel-meter" aria-hidden="true"><i /></span>
        <button className="channel-name" aria-pressed={on || (below > 0 && 'mixed')} onClick={() => setStored({ picked: togglePick(picked, pick) })}>{nameOf(pick)}<span className="sr-only">, {songCount(inside.length)}</span></button>
        {pick && canOpen(inside, pick) && <button className="btn alt" onClick={() => goTo([...trail, pick])}><span className="sr-only">{nameOf(pick)}: </span>Subgenres{below > 0 && ` (${below})`}</button>}
      </div>;
    })}</div>
    <div className="pick-bar" data-picked={picked.length > 0}>
      <h3 ref={listTitle} tabIndex={-1}><span role="status">{shown.length ? namesOf(shown) : here ? pickLabel(here) : 'All songs'}: {songCount(listed.length)}</span>
        {elsewhere.length > 0 && <span className="small dim">Also picked: {namesOf(elsewhere)}</span>}</h3>
      {picked.length > 0 && <div className="bar">
        <button className="btn alt" onClick={clear}>Clear</button>
        <button className="btn" onClick={() => setPreviewing(true)}>Preview {playlistCount(plan.length)}</button>
      </div>}
    </div>
    <SongSearch key={here ? keyOf(here) : ''} songs={listed} place={place} />
    {previewing && <PreviewDialog place={place} name={name} plan={plan} links={links} songs={songs} playlists={playlists} writes={writes}
      onDrop={key => setStored({ picked: picked.filter(pick => `${place}|${cardKey(pick)}` !== key) })}
      onCreated={() => setStored(NOTHING_PICKED)} onClose={() => setPreviewing(false)} />}
  </section>;
}

/** A song table with its own search. */
function SongSearch({ songs, place }: { songs: Song[]; place: string }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState(ROWS);
  const found = filterSongs(songs, { ...NO_FILTERS, text });
  return <>
    <input type="search" aria-label="Search these songs" placeholder="Search by song, artist or genre" value={text} onChange={e => { setText(e.target.value); setRows(ROWS); }} />
    {found.length ? <SongTable songs={found.slice(0, rows)} place={place} /> : <p>No songs match.</p>}
    {found.length > rows && <button className="btn alt" onClick={() => setRows(rows + ROWS)}>Show {number(Math.min(ROWS, found.length - rows))} more</button>}
  </>;
}
