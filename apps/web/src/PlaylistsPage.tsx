import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Strip } from './charts/MixedPlaylists.tsx';
import type { PageProps } from './Dashboard.tsx';
import { number, songCount } from './format.ts';
import { familyColor, inkOn, isGuess, type Song } from './library.ts';
import { PlaylistDialog } from './PlaylistDialog.tsx';
import { SongTable } from './SongTable.tsx';
import { channelsOf, goesIn, isOn, isWeak, planSplit, type SplitBy, type SplitChoices } from './split.ts';
import type { Writes } from './useWrites.ts';

const LIGHTS = 20;
const LIKED = 'liked';

export function PlaylistsPage({ songs, playlists, notices, writes, detail }: PageProps) {
  const sources = useMemo(() => [
    { id: LIKED, name: 'Liked songs', playlist: null, songs: songs.filter(s => s.liked) },
    ...playlists.map(p => ({ id: p.id, name: p.name, playlist: p, songs: songs.filter(s => s.playlistIds.includes(p.id)) })),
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
        {source.songs.length ? <MixingDesk key={source.id} name={source.name} songs={source.songs} writes={writes} />
          : <section className="panel"><h2>{source.name}</h2><p>{source.playlist?.unreadable ? 'Spotify does not let Sortwave read the songs of this playlist.' : 'There are no songs here to split.'}</p></section>}
      </div>
      {dialog && source.playlist && <PlaylistDialog action={dialog} playlist={source.playlist} writes={writes} onClose={() => setDialog(null)} />}
    </div>
  </>;
}

function MixingDesk({ name, songs, writes }: { name: string; songs: Song[]; writes: Writes }) {
  const [by, setBy] = useState<SplitBy>('family');
  const [choices, setChoices] = useState<SplitChoices>({ switched: {}, leftOut: new Set(), includeWeak: false });
  const [focus, setFocus] = useState<string | null | undefined>();
  const songList = useRef<HTMLHeadingElement>(null);
  const channels = useMemo(() => channelsOf(songs, by), [songs, by]);
  const plan = planSplit(name, channels, choices);
  const planned = new Set(plan.flatMap(p => p.trackIds));
  const guesses = songs.filter(s => planned.has(s.track.id) && isGuess(s.source)).length;
  const weak = songs.filter(s => s.group && isWeak(s)).length;
  const biggest = Math.max(1, ...channels.map(c => c.songs.length));
  const focused = channels.find(c => c.name === focus) ?? channels[0]!;

  function leaveOut(song: Song) {
    const leftOut = new Set(choices.leftOut);
    if (!leftOut.delete(song.track.id)) leftOut.add(song.track.id);
    setChoices({ ...choices, leftOut });
  }
  function seeSongs(channel: string | null) {
    setFocus(channel);
    songList.current?.scrollIntoView();
    songList.current?.focus({ preventScroll: true });
  }
  function split() {
    scrollTo(0, 0); // the progress shows at the top
    void writes.create(plan);
  }

  return <section className="panel" aria-labelledby="desk-title">
    <header><h2 id="desk-title">Split {name}</h2><p className="dim">{songCount(songs.length)}. Switch on the genres that should become their own playlist. Genres with one or two songs start off.</p></header>
    <div className="bar start">
      <span className="segments" role="group" aria-label="Split by">{([['family', 'By family'], ['group', 'By genre']] as const).map(([value, label]) =>
        <button key={value} aria-pressed={by === value} onClick={() => { setBy(value); setChoices({ ...choices, switched: {} }); setFocus(undefined); }}>{label}</button>)}</span>
      {weak > 0 && <label className="check"><input type="checkbox" checked={choices.includeWeak} onChange={e => setChoices({ ...choices, includeWeak: e.target.checked })} />
        Include {songCount(weak)} with a weak guess, from the artist's other songs or name</label>}
    </div>
    <div className="desk">{channels.map(channel => {
      const on = isOn(channel, choices);
      const going = channel.name ? channel.songs.filter(s => goesIn(s, choices)).length : channel.songs.length;
      const label = channel.name ?? 'Not sorted';
      return <div key={label} className="channel" data-on={on} data-focus={channel === focused}
        style={{ '--c': familyColor(channel.family), '--on': inkOn(channel.family), '--lights': Math.ceil(going / biggest * LIGHTS) } as CSSProperties}>
        <span className="channel-count">{number(going)}</span>
        <span className="channel-meter" aria-hidden="true"><i /></span>
        <span className="channel-name">{label}</span>
        {channel.name
          ? <button className="switch" aria-pressed={on} disabled={!going} aria-label={`Split out ${label}`} onClick={() => setChoices({ ...choices, switched: { ...choices.switched, [channel.name!]: !on } })}>{on ? 'On' : 'Off'}</button>
          : <span className="switch dim">Stays put</span>}
        <button className="link" onClick={() => seeSongs(channel.name)} aria-label={`See the songs in ${label}`}>See songs</button>
      </div>;
    })}</div>
    <div className="master">
      <div><b role="status">{plan.length ? `${songCount(planned.size)} go into ${plan.length} new ${plan.length === 1 ? 'playlist' : 'playlists'}` : 'Switch on at least one genre'}</b>
        <p className="dim">{plan.length ? `${guesses ? `${number(guesses)} of them use a guessed genre. ` : ''}${name} keeps all ${songCount(songs.length)}.` : 'Nothing changes until you create.'}</p></div>
      <button className="btn" disabled={!plan.length || writes.busy || writes.waiting > 0} onClick={split}>{plan.length > 1 ? `Create ${plan.length} playlists` : 'Create playlist'}</button>
    </div>
    <h3 ref={songList} tabIndex={-1} className="song-list-title">{focused.name ?? 'Not sorted'}: {songCount(focused.songs.length)}</h3>
    <SongTable songs={focused.songs} extra={song => {
      if (!focused.name) return null;
      if (!choices.includeWeak && isWeak(song)) return <span className="dim">Weak guess, stays out</span>;
      const out = choices.leftOut.has(song.track.id);
      return <button className="btn alt" aria-pressed={out} aria-label={`Leave out ${song.track.name}`} onClick={() => leaveOut(song)}>{out ? 'Put back' : 'Leave out'}</button>;
    }} />
  </section>;
}
