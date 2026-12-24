import { useLiveQuery } from 'dexie-react-hooks';
import { useDeferredValue, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LOGIN_LIFETIME_MS } from '@sortwave/spotify';
import { Brand } from './App.tsx';
import { Backdrop } from './Backdrop.tsx';
import { db, logOut, type Playlist, type Settings } from './db.ts';
import { buildSongs, familyColor, NO_FILTERS, pickFamily, type Filters, type Song } from './library.ts';
import { LibraryPage } from './LibraryPage.tsx';
import { MixPage } from './MixPage.tsx';
import { forgetSession, goToLogin } from './spotify.ts';
import { Tooltip } from './Tooltip.tsx';
import { useRefresh, type Refresh } from './useRefresh.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PAGES = { mix: 'Mix', library: 'Library' } as const;

export interface PageProps {
  songs: Song[];
  playlists: Playlist[];
  filters: Filters;
  onChange: (next: Partial<Filters>) => void;
  moving: boolean;
  notices: ReactNode;
}

function usePage(): keyof typeof PAGES {
  const hash = useSyncExternalStore(changed => {
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, () => location.hash.slice(1));
  return hash in PAGES ? hash as keyof typeof PAGES : 'mix';
}

export function Dashboard({ settings }: { settings: Partial<Settings> }) {
  const refresh = useRefresh();
  const page = usePage();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [moving, setMoving] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const playlists = useLiveQuery(() => db.playlists.toArray(), []) ?? [];
  const songs = useLiveQuery(async () => buildSongs(...await db.transaction('r', [db.tracks, db.liked, db.playlistItems, db.genres, db.overrides], () =>
    Promise.all([db.tracks.toArray(), db.liked.toArray(), db.playlistItems.toArray(), db.genres.toArray(), db.overrides.toArray()]))), []);
  useEffect(() => { scrollTo(0, 0); }, [page]);

  const notices = <Notices settings={settings} refresh={refresh} hasPlaylists={playlists.length > 0} />;
  const family = filters.genre && pickFamily(filters.genre);
  const props: PageProps = { songs: useDeferredValue(songs) ?? [], playlists, filters, moving, notices, onChange: next => setFilters({ ...filters, ...next }) };
  const Page = page === 'mix' ? MixPage : LibraryPage;

  return <>
    <Backdrop tint={family && familyColor(family)} moving={moving} tall={page === 'mix' && !!songs?.length} />
    <header className="top"><div className="wrap">
      <Brand />
      <nav aria-label="Main">{Object.entries(PAGES).map(([id, name]) => <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}>{name}</a>)}</nav>
      <button className="btn alt motion" aria-pressed={moving} onClick={() => setMoving(!moving)}>Motion</button>
      <button className="btn alt" onClick={refresh.run} disabled={refresh.busy}>{refresh.busy ? 'Refreshing' : 'Refresh'}</button>
      <button className="btn alt" disabled={refresh.busy} onClick={() => logOut().then(forgetSession)}>Log out</button>
    </div></header>
    <main>{songs?.length ? <Page {...props} /> : <section className="short-hero"><div className="wrap"><div className="hero-text">
      <h1>Your library by genre</h1>{notices}
      {songs && !refresh.busy && !refresh.error && <p>No songs here yet. Like some songs in Spotify, then refresh.</p>}
    </div></div><div id="horizon" /></section>}</main>
    <footer><p className="wrap dim">Songs and playlists come from <a href="https://open.spotify.com" target="_blank" rel="noreferrer">Spotify</a>. Genres come from <a href="https://musicbrainz.org" target="_blank" rel="noreferrer">MusicBrainz</a> tags, under <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 3.0</a>.</p></footer>
    <Tooltip />
  </>;
}

function Notices({ settings, refresh, hasPlaylists }: { settings: Partial<Settings>; refresh: Refresh; hasPlaylists: boolean }) {
  const loginEnds = (settings.loggedInAt ?? Date.now()) + LOGIN_LIFETIME_MS;
  const logInAgain = <button className="btn alt" onClick={() => goToLogin(settings.clientId!)}>Log in again</button>;
  return <>
    <p className="dim" role="status">{refresh.message}</p>
    {refresh.error && <div className="notice" role="alert"><span>{refresh.error}</span>{refresh.loginNeeded && logInAgain}</div>}
    {!refresh.loginNeeded && Date.now() > loginEnds - WEEK_MS && <div className="notice"><span>Your Spotify login ends soon. Your genre changes are kept when you log in again.</span>{logInAgain}</div>}
    {settings.playlistsMissing && !refresh.busy && <div className="notice"><span>Spotify returned no playlists.{hasPlaylists ? ' You see the ones from last time.' : ' If you have some, refresh or log in again.'}</span>{logInAgain}</div>}
  </>;
}
