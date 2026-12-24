import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Strip } from './charts/MixedPlaylists.tsx';
import type { PageProps } from './Dashboard.tsx';
import { number, songCount } from './format.ts';
import { canOpen, keyOf, pathTo, pickLabel, samePick } from './genreTree.ts';
import { addedAt, familyColor, filterSongs, inkOn, isGuess, newestFirst, NO_FILTERS, pickFamily, type GenrePick, type Song } from './library.ts';
import { PlaylistDialog } from './PlaylistDialog.tsx';
import { SongTable } from './SongTable.tsx';
import { cardsOf, channelsOf, countOn, goesIn, isWeak, planSplit, switchAll, type Card, type Channel, type SplitBy, type SplitChoices } from './split.ts';
import type { Writes } from './useWrites.ts';

const LIGHTS = 20;
const LIKED = 'liked';
const ALL = 'all';
const ROWS = 100;

const lastAdded = ({ id, songs }: { id: string; songs: Song[] }) => songs[0] ? addedAt(songs[0], id) : '';

export function PlaylistsPage({ songs, playlists, notices, writes, detail }: PageProps) {
  const sources = useMemo(() => [
    { id: LIKED, name: 'Liked songs', playlist: null, songs: newestFirst(songs.filter(s => s.liked), LIKED) },
    // Spotify does not say when a playlist changed, so the last added song stands for it.
    ...playlists.map(p => ({ id: p.id, name: p.name, playlist: p, songs: newestFirst(songs.filter(s => s.playlistIds.includes(p.id)), p.id) }))
      .sort((a, b) => lastAdded(b).localeCompare(lastAdded(a)) || a.name.localeCompare(b.name)),
  ], [songs, playlists]);
  const source = sources.find(s => s.id === detail) ?? sources.find(s => s.songs.length) ?? sources[0]!;
  const [dialog, setDialog] = useState<'rename' | 'remove' | null>(null);

  return <>
    <section className="short-hero"><div className="wrap"><div className="hero-text">
      <h1>Untangle your playlists</h1><p>Splitting by genre makes new private playlists and leaves the original alone.</p>{notices}
    </div></div><div id="horizon" /></section>
    <div className="wrap split-page">
      <nav className="panel playlist-list" aria-label="Playlists">{sources.map(s =>
        <a key={s.id} href={`#playlists/${s.id}`} aria-current={s === source ? 'true' : undefined}>
          <span className="bar"><b>{s.name}</b><span className="dim count">{number(s.songs.length)}</span></span><Strip songs={s.songs} />
        </a>)}</nav>
      <div className="playlist-detail">
        {source.playlist && <div className="bar start">
          {writes.owns(source.playlist) && <button className="btn alt" disabled={writes.busy} onClick={() => setDialog('rename')}>Rename</button>}
          <button className="btn alt" disabled={writes.busy} onClick={() => setDialog('remove')}>Remove</button>
        </div>}
        {source.songs.length ? <MixingDesk key={source.id} place={source.id} name={source.name} songs={source.songs} writes={writes} />
          : <section className="panel"><h2>{source.name}</h2><p>{source.playlist?.unreadable ? 'Spotify does not let Sortwave read the songs of this playlist.' : 'There are no songs here to split.'}</p></section>}
      </div>
      {dialog && source.playlist && <PlaylistDialog action={dialog} playlist={source.playlist} writes={writes} onClose={() => setDialog(null)} />}
    </div>
  </>;
}

const nameOf = ({ pick }: Channel) => pick ? pickLabel(pick) : 'Not sorted';

function MixingDesk({ place, name, songs, writes }: { place: string; name: string; songs: Song[]; writes: Writes }) {
  const [by, setBy] = useState<SplitBy>('family');
  const [choices, setChoices] = useState<SplitChoices>({ switched: {}, leftOut: new Set(), includeWeak: false });
  /** Genres that become one playlist for each subgenre. */
  const [opened, setOpened] = useState<GenrePick[]>([]);
  /** The genres the user went into, the current one last. */
  const [trail, setTrail] = useState<GenrePick[]>([]);
  const [focus, setFocus] = useState('');
  const songList = useRef<HTMLHeadingElement>(null);
  const levelTitle = useRef<HTMLHeadingElement>(null);
  const here = trail.at(-1) ?? null;
  const cards = useMemo(() => cardsOf(songs, by, here, opened), [songs, by, here, opened]);
  const channels = useMemo(() => channelsOf(songs, by, opened), [songs, by, opened]);
  const plan = planSplit(name, channels, choices);
  const planned = new Set(plan.flatMap(p => p.trackIds));
  const guesses = songs.filter(s => planned.has(s.track.id) && isGuess(s.source)).length;
  const weak = songs.filter(s => s.group && isWeak(s)).length;
  const biggest = Math.max(1, ...cards.map(c => c.songs.length));
  const focused = focus === ALL ? null : cards.find(c => c.key === focus) ?? cards[0]!;

  function goTo(next: GenrePick[]) {
    setTrail(next);
    setFocus('');
    requestAnimationFrame(() => {
      levelTitle.current?.focus({ preventScroll: true });
      levelTitle.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function splitFurther(card: Card) {
    const pick = card.pick!;
    if (!isOpened(pick)) {
      const next = [...opened, pick];
      setOpened(next);
      // A genre that was off stays off. Otherwise its small subgenres start off, as everywhere.
      if (!countOn(card, choices).on) setChoices(switchAll(cardsOf(songs, by, pick, next).flatMap(c => c.channels), false, choices));
    }
    goTo([...trail, pick]);
  }
  function putBackTogether(pick: GenrePick) {
    const on = cards.some(c => countOn(c, choices).on);
    setOpened(opened.filter(o => !pathTo(o).some(step => samePick(step, pick))));
    setChoices({ ...choices, switched: { ...choices.switched, [keyOf(pick)]: on } });
    goTo(trail.slice(0, -1));
  }
  const isOpened = (pick: GenrePick) => opened.some(o => samePick(o, pick));
  function leaveOut(song: Song) {
    const leftOut = new Set(choices.leftOut);
    if (!leftOut.delete(song.track.id)) leftOut.add(song.track.id);
    setChoices({ ...choices, leftOut });
  }
  function seeSongs(key: string) {
    setFocus(key);
    songList.current?.scrollIntoView();
    songList.current?.focus({ preventScroll: true });
  }
  function split() {
    scrollTo(0, 0); // the progress shows at the top
    void writes.create(plan);
  }

  return <section className="panel" aria-labelledby="desk-title">
    <header><h2 id="desk-title">Split {name}</h2><p className="dim">{songCount(songs.length)}. Each genre that is on becomes a playlist. Split it further to get one for each subgenre. Genres with one or two songs start off.</p></header>
    <div className="bar start">
      <span className="segments" role="group" aria-label="Split by">{([['family', 'By family'], ['group', 'By genre']] as const).map(([value, label]) =>
        <button key={value} aria-pressed={by === value} onClick={() => { setBy(value); setChoices({ ...choices, switched: {} }); setOpened([]); setTrail([]); setFocus(''); }}>{label}</button>)}</span>
      {weak > 0 && <label className="check"><input type="checkbox" checked={choices.includeWeak} onChange={e => setChoices({ ...choices, includeWeak: e.target.checked })} />
        Include {songCount(weak)} with a weak guess, from the artist's other songs or name</label>}
    </div>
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
      return <div key={key} className="channel" data-on={on > 0} data-focus={card === focused}
        style={{ '--c': familyColor(family), '--on': inkOn(family), '--lights': Math.ceil(going / biggest * LIGHTS) } as CSSProperties}>
        <span className="channel-count">{number(going)}</span>
        <span className="channel-meter" aria-hidden="true"><i /></span>
        <span className="channel-name">{label}</span>
        {pick
          ? <button className="switch" aria-pressed={allOn || (on > 0 && 'mixed')} disabled={!of} aria-label={`${opens ? 'All of ' : ''}${label}`}
            onClick={() => setChoices(switchAll(card.channels, !allOn, choices))}>{!opens ? allOn ? 'On' : 'Off' : allOn ? 'All on' : on ? `${on} of ${of} on` : 'All off'}</button>
          : <span className="switch dim">Stays put</span>}
        {opens && <button className="btn" onClick={() => splitFurther(card)} aria-label={isOpened(pick) ? `See the subgenres of ${label}` : `Split ${label} further`}>{isOpened(pick) ? 'Subgenres' : 'Split further'}</button>}
        <button className="link" onClick={() => seeSongs(key)} aria-label={`See the songs in ${label}`}>See songs</button>
      </div>;
    })}</div>
    <div className="master">
      <div><b role="status">{plan.length ? `${songCount(planned.size)} go into ${plan.length} new ${plan.length === 1 ? 'playlist' : 'playlists'}` : 'Switch on at least one genre'}</b>
        <p className="dim">{plan.length ? `${here ? 'This counts all genres, not only the ones shown here. ' : ''}${guesses ? `${number(guesses)} of them use a guessed genre. ` : ''}${name} keeps all ${songCount(songs.length)}.` : 'Nothing changes until you create.'}</p></div>
      <button className="btn" disabled={!plan.length || writes.busy || writes.waiting > 0} onClick={split}>{plan.length > 1 ? `Create ${plan.length} playlists` : 'Create playlist'}</button>
    </div>
    <div className="bar">
      <h3 ref={songList} tabIndex={-1} className="song-list-title">{focused ? nameOf(focused) : 'All songs'}: {songCount((focused?.songs ?? songs).length)}</h3>
      {focused && <button className="link" onClick={() => setFocus(ALL)}>See all {songCount(songs.length)}</button>}
    </div>
    <SongSearch key={focused?.key ?? ALL} songs={focused?.songs ?? songs} place={place} extra={song => {
      if (!song.group) return null;
      if (!choices.includeWeak && isWeak(song)) return <span className="dim" data-tip="Its genre is a weak guess. Confirm it to put it in the split.">Stays out</span>;
      const out = choices.leftOut.has(song.track.id);
      return <button className="btn alt" aria-pressed={out} aria-label={`Leave out ${song.track.name}`} onClick={() => leaveOut(song)}>{out ? 'Put back' : 'Leave out'}</button>;
    }} />
  </section>;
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
