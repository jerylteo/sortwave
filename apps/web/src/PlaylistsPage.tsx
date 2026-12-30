import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Strip } from './charts/MixedPlaylists.tsx';
import { db, type Playlist, type Split } from './db.ts';
import type { PageProps } from './Dashboard.tsx';
import { number, playlistCount, songCount } from './format.ts';
import { canOpen, keyOf, pathTo, pickLabel, samePick } from './genreTree.ts';
import { addedAt, familyColor, filterSongs, inkOn, isGuess, newestFirst, NO_FILTERS, pickFamily, type GenrePick, type Song } from './library.ts';
import { PlaylistDialog } from './PlaylistDialog.tsx';
import { FitsPanel } from './FitsPanel.tsx';
import { SongTable } from './SongTable.tsx';
import { cardsOf, channelsOf, countOn, goesIn, isWeak, planSplit, shownCards, songsIn, switchAll, matchEarlier, type Card, type Channel, type SplitChoices } from './split.ts';
import { useSessionState } from './useSessionState.ts';
import type { Writes } from './useWrites.ts';
import { withFreeNames, type NewPlaylist } from './writes.ts';

const LIGHTS = 20;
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
      <h1>Untangle your playlists</h1><p>Splitting by genre makes new private playlists and leaves the original alone.</p>{notices}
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
        {source.songs.length ? <MixingDesk key={source.id} place={source.id} name={source.name} songs={source.songs} playlists={everyPlaylist} writes={writes} />
          : <section className="panel"><h2>{source.name}</h2><p>{source.playlist?.unreadable ? 'Spotify does not let Sortwave read the songs of this playlist.' : 'There are no songs here to split.'}</p></section>}
      </div>
      {dialog && source.playlist && <PlaylistDialog action={dialog} playlist={source.playlist} writes={writes} onClose={() => setDialog(null)} />}
    </div>
  </>;
}

const NO_LINKS: Split[] = [];
const nameOf = ({ pick }: Channel) => pick ? pickLabel(pick) : 'Not sorted';
const NAMED = 3;
const namesOf = (cards: Card[]) => !cards.length ? 'All songs' : cards.length > NAMED ? `${cards.length} genres`
  : cards.map(nameOf).join(', ').replace(/, (?=[^,]*$)/, ' and ');

interface StoredSplit {
  switched: Record<string, boolean>;
  leftOut: string[];
  includeWeak: boolean;
  /** Genres that become one playlist for each subgenre. */
  opened: GenrePick[];
  /** Makes new playlists even when an earlier split made them before. */
  newCopies: boolean;
}
const NEW_SPLIT: StoredSplit = { switched: {}, leftOut: [], includeWeak: false, opened: [], newCopies: false };

function MixingDesk({ place, name, songs, playlists, writes }: { place: string; name: string; songs: Song[]; playlists: Playlist[]; writes: Writes }) {
  const [stored, setStored] = useSessionState(`split ${place}`, NEW_SPLIT);
  const { opened, newCopies } = stored;
  const choices = useMemo((): SplitChoices => ({ ...stored, leftOut: new Set(stored.leftOut) }), [stored]);
  const setChoices = ({ switched, leftOut, includeWeak }: SplitChoices, nowOpened = opened) =>
    setStored({ ...stored, switched, includeWeak, leftOut: [...leftOut], opened: nowOpened });
  const links = useLiveQuery(() => db.splits.toArray(), []) ?? NO_LINKS;
  /** The genres the user went into, the current one last. */
  const [trail, setTrail] = useState<GenrePick[]>([]);
  /** The genres whose songs are listed, by key. Empty lists all songs, and null is the start: the first genre. */
  const [shown, setShown] = useState<string[] | null>(null);
  const songList = useRef<HTMLHeadingElement>(null);
  const levelTitle = useRef<HTMLHeadingElement>(null);
  const here = trail.at(-1) ?? null;
  const cards = useMemo(() => cardsOf(songs, here, opened), [songs, here, opened]);
  const channels = useMemo(() => channelsOf(songs, opened), [songs, opened]);
  const plan = planSplit({ id: place, name }, channels, choices);
  const earlier = matchEarlier(plan, links, playlists.filter(p => p.id !== place && writes.owns(p)), songs);
  const { create, update } = newCopies ? { create: plan, update: [] } : earlier;
  const updating = update.filter(u => u.trackIds.length);
  // The same names that Spotify gets, also when a name is taken.
  const creating = withFreeNames(create, playlists.map(p => p.name));
  const nothingToDo = !create.length && !updating.length;
  const planned = new Set(plan.flatMap(p => p.trackIds));
  const guesses = songs.filter(s => planned.has(s.track.id) && isGuess(s.source)).length;
  const weak = songs.filter(s => s.group && isWeak(s)).length;
  const biggest = Math.max(1, ...cards.map(c => c.songs.length));
  const showing = shownCards(cards, shown);
  const listed = songsIn(showing, songs);

  function goTo(next: GenrePick[]) {
    setTrail(next);
    setShown(null);
    requestAnimationFrame(() => {
      levelTitle.current?.focus({ preventScroll: true });
      levelTitle.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function splitFurther(card: Card) {
    const pick = card.pick!;
    if (!isOpened(pick)) {
      const next = [...opened, pick];
      // A genre that was off stays off. Otherwise its small subgenres start off, as everywhere.
      setChoices(countOn(card, choices).on ? choices : switchAll(cardsOf(songs, pick, next).flatMap(c => c.channels), false, choices), next);
    }
    goTo([...trail, pick]);
  }
  function putBackTogether(pick: GenrePick) {
    const on = cards.some(c => countOn(c, choices).on);
    setChoices({ ...choices, switched: { ...choices.switched, [keyOf(pick)]: on } }, opened.filter(o => !pathTo(o).some(step => samePick(step, pick))));
    goTo(trail.slice(0, -1));
  }
  const isOpened = (pick: GenrePick) => opened.some(o => samePick(o, pick));
  function leaveOut(song: Song) {
    const leftOut = new Set(choices.leftOut);
    if (!leftOut.delete(song.track.id)) leftOut.add(song.track.id);
    setChoices({ ...choices, leftOut });
  }
  const toggleShown = (card: Card) => setShown((showing.includes(card) ? showing.filter(c => c !== card) : [...showing, card]).map(c => c.key));
  function goToSongs() {
    songList.current?.scrollIntoView();
    songList.current?.focus({ preventScroll: true });
  }

  return <section className="panel" aria-labelledby="desk-title">
    <header><h2 id="desk-title">Split {name}</h2><p className="dim">{songCount(songs.length)}. Each genre that is on becomes a playlist. Split it further to get one for each subgenre. Genres with one or two songs start off.</p></header>
    {weak > 0 && <label className="check"><input type="checkbox" checked={choices.includeWeak} onChange={e => setChoices({ ...choices, includeWeak: e.target.checked })} />
      Include {songCount(weak)} with a weak guess, from the artist's other songs or name</label>}
    {here && <div className="bar start level-bar">
      <button className="btn" onClick={() => goTo(trail.slice(0, -1))}><span aria-hidden="true">‹&nbsp;</span>Back</button>
      <h3 ref={levelTitle} tabIndex={-1}><button className="link" onClick={() => goTo([])}>All genres</button>
        {trail.map((step, i) => <span key={keyOf(step)}><span aria-hidden="true"> › </span>
          {step === here ? pickLabel(step) : <button className="link" onClick={() => goTo(trail.slice(0, i + 1))}>{pickLabel(step)}</button>}</span>)}</h3>
      <button className="btn alt" onClick={() => putBackTogether(here)}>Keep {pickLabel(here)} as one playlist</button>
    </div>}
    <div className="desk">{cards.map(card => {
      const { key, pick } = card;
      const family = pick && pickFamily(pick);
      const going = pick ? card.songs.filter(s => goesIn(s, choices)).length : card.songs.length;
      const label = nameOf(card);
      const opens = pick && canOpen(card.songs, pick);
      const { on, of } = countOn(card, choices);
      const allOn = of > 0 && on === of;
      return <div key={key} className="channel" data-on={on > 0} data-shown={showing.includes(card)}
        style={{ '--c': familyColor(family), '--on': inkOn(family), '--lights': Math.ceil(going / biggest * LIGHTS) } as CSSProperties}>
        <span className="channel-count">{number(going)}</span>
        <span className="channel-meter" aria-hidden="true"><i /></span>
        <span className="channel-name">{label}</span>
        {pick
          ? <button className="switch" aria-pressed={allOn || (on > 0 && 'mixed')} disabled={!of} onClick={() => setChoices(switchAll(card.channels, !allOn, choices))}><span className="sr-only">{label}: </span>{!opens ? allOn ? 'On' : 'Off' : allOn ? 'All on' : on ? `${on} of ${of} on` : 'All off'}</button>
          : <span className="switch dim">Stays put</span>}
        {opens && <button className="btn" onClick={() => splitFurther(card)} ><span>{isOpened(pick) ? 'Subgenres' : 'Split further'}</span><span className="sr-only">: {label}</span></button>}
        <button className="link" aria-pressed={showing.includes(card)} onClick={() => toggleShown(card)}>Show songs<span className="sr-only">: {label}</span></button>
      </div>;
    })}</div>
    <div><button className="link go-to-songs" onClick={goToSongs}>Go to the songs: {namesOf(showing)}, {number(listed.length)}</button></div>
    {earlier.update.length > 0 && <label className="check"><input type="checkbox" checked={!newCopies} onChange={e => setStored({ ...stored, newCopies: !e.target.checked })} />
      <span>Add new songs to the {playlistCount(earlier.update.length)} you already have from this split, instead of making new copies</span></label>}
    <p className="dim">{plan.length ? `${here ? 'The count below is for all genres, not only the ones shown here. ' : ''}${guesses ? `${number(guesses)} of the songs use a guessed genre. ` : ''}${name} keeps all ${songCount(songs.length)}.` : 'Nothing changes until you create.'}</p>
    <div className="master">
      <div className="planned">
        <b role="status">{summary(plan, create, updating)}</b>
        {!nothingToDo && <div className="planned-lists" role="group" aria-label="Playlists in this split" tabIndex={0}>
          <PlannedList title={updating.length ? 'New playlists' : null} items={creating.map(p => ({ key: p.splitKey!, name: p.name, count: p.trackIds.length }))} />
          <PlannedList title={create.length ? 'Add to' : null} sign="+" items={updating.map(u => ({ key: u.playlist.id, name: u.playlist.name, count: u.trackIds.length }))} />
        </div>}
      </div>
      <button className="btn" disabled={nothingToDo || writes.busy || writes.waiting > 0} onClick={() => writes.split({ create, update: updating })}>
        {updating.length && !writes.allowed ? `Allow and ${buttonLabel(create.length, updating.length).toLowerCase()}` : buttonLabel(create.length, updating.length)}</button>
    </div>
    <div className="bar">
      <h3 ref={songList} tabIndex={-1} className="song-list-title">{namesOf(showing)}: {songCount(listed.length)}</h3>
      {showing.length > 0 && <button className="link" onClick={() => setShown([])}>See all {songCount(songs.length)}</button>}
    </div>
    <SongSearch key={here ? keyOf(here) : ''} songs={listed} place={place} extra={song => {
      if (!song.group) return null;
      if (!choices.includeWeak && isWeak(song)) return <span className="dim" data-tip="Its genre is a weak guess. Confirm it to put it in the split.">Stays out</span>;
      const out = choices.leftOut.has(song.track.id);
      return <button className="btn alt" aria-label={`${out ? 'Put back' : 'Leave out'} ${song.track.name}`} onClick={() => leaveOut(song)}>{out ? 'Put back' : 'Leave out'}</button>;
    }} />
  </section>;
}

/** Names each playlist that the split makes or adds to. The title is only needed when there are both. */
function PlannedList({ title, sign = '', items }: { title: string | null; sign?: string; items: { key: string; name: string; count: number }[] }) {
  if (!items.length) return null;
  return <>
    {title && <p className="small dim">{title}</p>}
    <ul>{items.map(({ key, name, count }) => <li key={key}><span>{name}</span> <span className="dim count">{sign}{number(count)}<span className="sr-only"> {count === 1 ? 'song' : 'songs'}</span></span></li>)}</ul>
  </>;
}

function summary(plan: NewPlaylist[], create: NewPlaylist[], update: { trackIds: string[] }[]): string {
  if (!plan.length) return 'Switch on at least one genre';
  const count = (list: { trackIds: string[] }[]) => songCount(new Set(list.flatMap(p => p.trackIds)).size);
  const parts = [
    update.length && `${count(update)} to add to ${playlistCount(update.length)}`,
    create.length && `${count(create)} for ${create.length} new ${create.length === 1 ? 'playlist' : 'playlists'}`,
  ].filter(Boolean);
  return parts.join(', ') || 'Your split playlists already have all these songs';
}

function buttonLabel(create: number, update: number): string {
  if (update) return create ? `Update ${update} and create ${create}` : `Update ${playlistCount(update)}`;
  return create > 1 ? `Create ${create} playlists` : 'Create playlist';
}

/** A song table with its own search. */
function SongSearch({ songs, place, extra }: { songs: Song[]; place: string; extra: (song: Song) => ReactNode }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState(ROWS);
  const found = filterSongs(songs, { ...NO_FILTERS, text });
  return <>
    <input type="search" aria-label="Search these songs" placeholder="Search by song, artist or genre" value={text} onChange={e => { setText(e.target.value); setRows(ROWS); }} />
    {found.length ? <SongTable songs={found.slice(0, rows)} place={place} extra={extra} /> : <p>No songs match.</p>}
    {found.length > rows && <button className="btn alt" onClick={() => setRows(rows + ROWS)}>Show {number(Math.min(ROWS, found.length - rows))} more</button>}
  </>;
}
