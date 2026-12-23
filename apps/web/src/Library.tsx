import { useLiveQuery } from 'dexie-react-hooks';
import { useDeferredValue, useMemo, useState, type CSSProperties } from 'react';
import { genreLabel } from '@sortwave/genre';
import { LOGIN_LIFETIME_MS } from '@sortwave/spotify';
import { Brand } from './App.tsx';
import { db, logOut, type Settings } from './db.ts';
import { GenreDialog, setGenre } from './GenreDialog.tsx';
import { buildSongs, countGroups, filterSongs, groupColor, isGuess, NO_FILTERS, NO_GROUP, SOURCE_LABELS, type Filters, type Song } from './library.ts';
import { forgetSession, goToLogin } from './spotify.ts';
import { useRefresh } from './useRefresh.ts';

const PAGE = 100;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const number = (n: number) => n.toLocaleString();
const songCount = (n: number) => `${number(n)} ${n === 1 ? 'song' : 'songs'}`;
const colorOf = (group: string | null) => ({ '--c': groupColor(group) }) as CSSProperties;

export function Library({ settings }: { settings: Partial<Settings> }) {
  const refresh = useRefresh();
  const playlists = useLiveQuery(() => db.playlists.toArray(), []) ?? [];
  const songs = useLiveQuery(async () => buildSongs(...await db.transaction('r', [db.tracks, db.liked, db.playlistItems, db.genres, db.overrides], () =>
    Promise.all([db.tracks.toArray(), db.liked.toArray(), db.playlistItems.toArray(), db.genres.toArray(), db.overrides.toArray()]))), []);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<Song | null>(null);
  const applied = useDeferredValue(filters);
  const visible = useMemo(() => filterSongs(songs ?? [], applied).sort((a, b) => a.track.name.localeCompare(b.track.name)), [songs, applied]);
  const groups = useMemo(() => countGroups(filterSongs(songs ?? [], applied, 'group')), [songs, applied]);
  const biggest = Math.max(1, ...groups.map(g => g.count));
  const sorted = songs?.filter(s => s.group).length ?? 0;
  const loginEnds = (settings.loggedInAt ?? Date.now()) + LOGIN_LIFETIME_MS;

  function change(next: Partial<Filters>) {
    setFilters({ ...filters, ...next });
    setShown(PAGE);
  }
  const logInAgain = <button className="btn alt" onClick={() => goToLogin(settings.clientId!)}>Log in again</button>;

  return <>
    <header className="top"><div className="wrap">
      <Brand />
      <button className="btn alt" onClick={refresh.run} disabled={refresh.busy}>{refresh.busy ? 'Refreshing' : 'Refresh'}</button>
      <button className="btn alt" disabled={refresh.busy} onClick={() => logOut().then(forgetSession)}>Log out</button>
    </div></header>
    <main className="wrap library">
      <div>
        <h1>Your library by genre</h1>
        {!!songs?.length && <p>{number(sorted)} of {songCount(songs.length)} have a genre to sort by.</p>}
        <p className="dim" role="status">{refresh.message}</p>
      </div>
      {refresh.error && <div className="notice" role="alert"><span>{refresh.error}</span>{refresh.loginNeeded && logInAgain}</div>}
      {!refresh.loginNeeded && Date.now() > loginEnds - WEEK_MS && <div className="notice"><span>Your Spotify login ends soon. Your genre changes are kept when you log in again.</span>{logInAgain}</div>}
      {settings.playlistsMissing && !refresh.busy && <div className="notice"><span>Spotify returned no playlists.{playlists.length ? ' You see the ones from last time.' : ' If you have some, refresh or log in again.'}</span>{logInAgain}</div>}
      {!songs?.length ? !refresh.busy && songs && <p>No songs here yet. Like some songs in Spotify, then refresh.</p> : <>
        <div className="filters">
          <input type="search" aria-label="Search songs" placeholder="Search by song, artist or genre" value={filters.text} onChange={e => change({ text: e.target.value })} />
          <select aria-label="Where the song is" value={filters.place} onChange={e => change({ place: e.target.value })}>
            <option value="">Whole library</option><option value="liked">Liked songs</option>
            {playlists.map(p => <option key={p.id} value={p.id} disabled={p.unreadable}>{p.name}{p.unreadable ? ' (Spotify does not share its songs)' : ''}</option>)}
          </select>
          <select aria-label="How the genre was found" value={filters.source} onChange={e => change({ source: e.target.value })}>
            <option value="">Any genre source</option><option value="guess">All guessed genres</option>
            {Object.entries(SOURCE_LABELS).map(([source, label]) => <option key={source} value={source}>{label}</option>)}
          </select>
        </div>
        <section className="panel" aria-labelledby="groups-title">
          <h2 id="groups-title">Genres</h2>
          <div className="groups">{groups.map(({ group, count }) =>
            <button key={group} aria-pressed={filters.group === group} onClick={() => change({ group: filters.group === group ? '' : group })} style={colorOf(group)}>
              <span>{group}</span><span className="count">{number(count)}</span>
              <span className="meter" style={{ '--share': count / biggest } as CSSProperties} />
            </button>)}</div>
          {groups.some(g => g.group === NO_GROUP) && <p className="dim">"{NO_GROUP}" holds songs with no genre, or only a broad one such as electronic.</p>}
        </section>
        <section className="panel" aria-label="Songs">
          <div className="bar"><strong role="status">{songCount(visible.length)}</strong>
            {Object.values(filters).some(Boolean) && <button className="btn alt" onClick={() => change(NO_FILTERS)}>Clear filters</button>}</div>
          {visible.length > 0 && <table>
            <thead><tr><th>Song</th><th>Genre</th><th>How it was found</th><th aria-label="Actions" /></tr></thead>
            <tbody>{visible.slice(0, shown).map(song => <SongRow key={song.track.id} song={song} onEdit={() => setEditing(song)} />)}</tbody>
          </table>}
          {visible.length > shown && <button className="btn alt" onClick={() => setShown(shown + PAGE)}>Show {number(Math.min(PAGE, visible.length - shown))} more</button>}
        </section>
      </>}
      <p className="dim">Songs and playlists come from <a href="https://open.spotify.com" target="_blank" rel="noreferrer">Spotify</a>. Genres come from <a href="https://musicbrainz.org" target="_blank" rel="noreferrer">MusicBrainz</a> tags, under <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 3.0</a>.</p>
    </main>
    {editing && <GenreDialog song={editing} onClose={() => setEditing(null)} />}
  </>;
}

function SongRow({ song, onEdit }: { song: Song; onEdit: () => void }) {
  const { track, genre, group, source } = song;
  return <tr>
    <th scope="row"><a href={`https://open.spotify.com/track/${track.id}`} target="_blank" rel="noreferrer">{track.name}</a>
      <span className="small dim">{track.artists.map(a => a.name).join(', ')}</span></th>
    <td>{genre ? <><span className="swatch" style={colorOf(group)} />{genreLabel(genre)}<span className="small dim">{group ?? 'Too broad to sort by'}</span></> : <span className="dim">None</span>}</td>
    <td className={isGuess(source) ? 'warn' : 'dim'}>{SOURCE_LABELS[source]}</td>
    <td><div className="actions">
      {genre && isGuess(source) && <button className="btn alt" onClick={() => setGenre(song, genre)} aria-label={`Confirm the genre of ${track.name}`}>Confirm</button>}
      <button className="btn alt" onClick={onEdit} aria-label={`Change the genre of ${track.name}`}>Change</button>
    </div></td>
  </tr>;
}
