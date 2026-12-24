import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Strip } from './charts/MixedPlaylists.tsx';
import type { PageProps } from './Dashboard.tsx';
import { number, songCount } from './format.ts';
import { canOpen, keyOf, pathTo, pickLabel, samePick } from './genreTree.ts';
import { addedAt, familyColor, inkOn, isGuess, newestFirst, pickFamily, type GenrePick, type Song } from './library.ts';
import { PlaylistDialog } from './PlaylistDialog.tsx';
import { SongTable } from './SongTable.tsx';
import { channelsOf, goesIn, isOn, isWeak, planSplit, type Channel, type SplitBy, type SplitChoices } from './split.ts';
import type { Writes } from './useWrites.ts';

const LIGHTS = 20;
const LIKED = 'liked';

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
  const [focus, setFocus] = useState('');
  const [opened, setOpened] = useState<GenrePick[]>([]);
  const songList = useRef<HTMLHeadingElement>(null);
  const channels = useMemo(() => channelsOf(songs, by, opened), [songs, by, opened]);
  const plan = planSplit(name, channels, choices);
  const planned = new Set(plan.flatMap(p => p.trackIds));
  const guesses = songs.filter(s => planned.has(s.track.id) && isGuess(s.source)).length;
  const weak = songs.filter(s => s.group && isWeak(s)).length;
  const biggest = Math.max(1, ...channels.map(c => c.songs.length));
  const focused = channels.find(c => c.key === focus) ?? channels[0]!;

  function leaveOut(song: Song) {
    const leftOut = new Set(choices.leftOut);
    if (!leftOut.delete(song.track.id)) leftOut.add(song.track.id);
    setChoices({ ...choices, leftOut });
  }
  function seeSongs(channel: string) {
    setFocus(channel);
    songList.current?.scrollIntoView();
    songList.current?.focus({ preventScroll: true });
  }
  function split() {
    scrollTo(0, 0); // the progress shows at the top
    void writes.create(plan);
  }

  return <section className="panel" aria-labelledby="desk-title">
    <header><h2 id="desk-title">Split {name}</h2><p className="dim">{songCount(songs.length)}. Switch on the genres that should become their own playlist. Split a genre further to get its subgenres. Genres with one or two songs start off.</p></header>
    <div className="bar start">
      <span className="segments" role="group" aria-label="Split by">{([['family', 'By family'], ['group', 'By genre']] as const).map(([value, label]) =>
        <button key={value} aria-pressed={by === value} onClick={() => { setBy(value); setChoices({ ...choices, switched: {} }); setFocus(''); setOpened([]); }}>{label}</button>)}</span>
      {weak > 0 && <label className="check"><input type="checkbox" checked={choices.includeWeak} onChange={e => setChoices({ ...choices, includeWeak: e.target.checked })} />
        Include {songCount(weak)} with a weak guess, from the artist's other songs or name</label>}
    </div>
    {opened.length > 0 && <div className="bar start">{opened.map(pick =>
      <button key={keyOf(pick)} className="chip" style={{ '--c': familyColor(pickFamily(pick)) } as CSSProperties} aria-label={`Put ${pickLabel(pick)} back together`}
        onClick={() => setOpened(opened.filter(o => !pathTo(o).some(step => samePick(step, pick))))}><i className="swatch" />{pickLabel(pick)} is split further<span aria-hidden="true">×</span></button>)}</div>}
    <div className="desk">{channels.map(channel => {
      const on = isOn(channel, choices);
      const { pick } = channel;
      const family = pick && pickFamily(pick);
      const going = pick ? channel.songs.filter(s => goesIn(s, choices)).length : channel.songs.length;
      const label = nameOf(channel);
      return <div key={channel.key} className="channel" data-on={on} data-focus={channel === focused}
        style={{ '--c': familyColor(family), '--on': inkOn(family), '--lights': Math.ceil(going / biggest * LIGHTS) } as CSSProperties}>
        <span className="channel-count">{number(going)}</span>
        <span className="channel-meter" aria-hidden="true"><i /></span>
        <span className="channel-name">{label}</span>
        {pick
          ? <button className="switch" aria-pressed={on} disabled={!going} aria-label={`Split out ${label}`} onClick={() => setChoices({ ...choices, switched: { ...choices.switched, [channel.key]: !on } })}>{on ? 'On' : 'Off'}</button>
          : <span className="switch dim">Stays put</span>}
        {pick && canOpen(channel.songs, pick) && <button className="link" onClick={() => setOpened([...opened, pick])} aria-label={`Split ${label} into subgenres`}>Split further</button>}
        <button className="link" onClick={() => seeSongs(channel.key)} aria-label={`See the songs in ${label}`}>See songs</button>
      </div>;
    })}</div>
    <div className="master">
      <div><b role="status">{plan.length ? `${songCount(planned.size)} go into ${plan.length} new ${plan.length === 1 ? 'playlist' : 'playlists'}` : 'Switch on at least one genre'}</b>
        <p className="dim">{plan.length ? `${guesses ? `${number(guesses)} of them use a guessed genre. ` : ''}${name} keeps all ${songCount(songs.length)}.` : 'Nothing changes until you create.'}</p></div>
      <button className="btn" disabled={!plan.length || writes.busy || writes.waiting > 0} onClick={split}>{plan.length > 1 ? `Create ${plan.length} playlists` : 'Create playlist'}</button>
    </div>
    <h3 ref={songList} tabIndex={-1} className="song-list-title">{nameOf(focused)}: {songCount(focused.songs.length)}</h3>
    <SongTable songs={focused.songs} place={place} extra={song => {
      if (!focused.pick) return null;
      if (!choices.includeWeak && isWeak(song)) return <span className="dim">Weak guess, stays out</span>;
      const out = choices.leftOut.has(song.track.id);
      return <button className="btn alt" aria-pressed={out} aria-label={`Leave out ${song.track.name}`} onClick={() => leaveOut(song)}>{out ? 'Put back' : 'Leave out'}</button>;
    }} />
  </section>;
}
