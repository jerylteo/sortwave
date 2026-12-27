import { useLiveQuery } from 'dexie-react-hooks';
import { useDeferredValue, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LOGIN_LIFETIME_MS } from '@sortwave/spotify';
import { ActivityDialog } from './ActivityDialog.tsx';
import { Brand } from './App.tsx';
import { Backdrop } from './Backdrop.tsx';
import { ExportReminder } from './CorrectionsBar.tsx';
import { db, DEMO, logOut, type Playlist, type Settings } from './db.ts';
import { FirstSync, SetupHelp } from './FirstSync.tsx';
import { GenreNotice, GenreProvider } from './GenreChanges.tsx';
import { newLikes } from './inbox.ts';
import { buildSongs, familyColor, NO_FILTERS, pickFamily, withoutGonePlace, type Filters, type Song } from './library.ts';
import { LibraryPage } from './LibraryPage.tsx';
import { MixPage } from './MixPage.tsx';
import { NewLikesPage } from './NewLikesPage.tsx';
import { PlaylistsPage } from './PlaylistsPage.tsx';
import { forgetSession, goToLogin } from './spotify.ts';
import { SourceLinks } from './SourceLinks.tsx';
import { Tooltip } from './Tooltip.tsx';
import { useSessionState } from './useSessionState.ts';
import { useRefresh, type Refresh } from './useRefresh.ts';
import { useWrites, type Writes } from './useWrites.ts';
import { WriteNotice } from './WriteNotice.tsx';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PAGES = { mix: 'Mix', library: 'Library', playlists: 'Playlists', new: 'New likes' } as const;

const NO_SONGS: Song[] = [];
const NO_PLAYLISTS: Playlist[] = [];

export interface PageProps {
  songs: Song[];
  playlists: Playlist[];
  /** New likes that wait to be filed. */
  inbox: Song[];
  filters: Filters;
  onChange: (next: Partial<Filters>) => void;
  moving: boolean;
  notices: ReactNode;
  writes: Writes;
  /** What follows the page name in the address, such as a playlist ID. */
  detail: string;
}

function usePage(): [page: keyof typeof PAGES, detail: string] {
  const hash = useSyncExternalStore(changed => {
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, () => location.hash.slice(1));
  const [page = '', detail = ''] = hash.split('/');
  return page in PAGES ? [page as keyof typeof PAGES, detail] : ['mix', ''];
}

export function Dashboard({ settings }: { settings: Partial<Settings> }) {
  const refresh = useRefresh();
  const writes = useWrites(settings);
  const [page, detail] = usePage();
  const [showLog, setShowLog] = useState(false);
  const [chosen, setFilters] = useSessionState<Filters>('filters', NO_FILTERS);
  const [moving, setMoving] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const playlists = useLiveQuery(() => db.playlists.toArray(), []) ?? NO_PLAYLISTS;
  const filters = useMemo(() => withoutGonePlace(chosen, playlists), [chosen, playlists]);
  const songs = useLiveQuery(async () => buildSongs(...await db.transaction('r', [db.tracks, db.liked, db.playlistItems, db.genres, db.overrides], () =>
    Promise.all([db.tracks.toArray(), db.liked.toArray(), db.playlistItems.toArray(), db.genres.toArray(), db.overrides.toArray()]))), []);
  useEffect(() => {
    scrollTo(0, 0);
    document.title = `${PAGES[page]} - Sortwave`;
  }, [page]);

  const notices = <Notices settings={settings} refresh={refresh} hasPlaylists={playlists.length > 0} />;
  const family = filters.genre && pickFamily(filters.genre);
  const shownSongs = useDeferredValue(songs) ?? NO_SONGS;
  const skipped = useLiveQuery(() => db.skipped.toCollection().primaryKeys(), []);
  const inbox = useMemo(() => settings.inboxSince && skipped
    ? newLikes(shownSongs, new Set(playlists.filter(p => p.ownerId === settings.userId).map(p => p.id)), new Set(skipped), settings.inboxSince)
    : [], [shownSongs, playlists, skipped, settings.inboxSince, settings.userId]);
  const props: PageProps = { songs: shownSongs, playlists, inbox, filters, moving, notices, writes, detail, onChange: next => setFilters({ ...filters, ...next }) };
  const waiting = (list: Song[]) => list.every(s => s.source === 'waiting');
  // Until the genres of the first songs are here, every chart would say that nothing has a genre.
  const firstSync = !refresh.error && !!songs && (waiting(songs) ? refresh.busy || songs.length > 0 : shownSongs.length > 0 && waiting(shownSongs));
  const ready = !!songs?.length && !firstSync;
  const Page = { mix: MixPage, library: LibraryPage, playlists: PlaylistsPage, new: NewLikesPage }[page];

  return <GenreProvider songs={shownSongs}>
    <Backdrop tint={family && familyColor(family)} moving={moving} tall={page === 'mix' && ready} />
    <header className="top"><div className="wrap">
      <Brand />
      <nav aria-label="Main">{Object.entries(PAGES).map(([id, name]) => <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}>{id === 'new' ? <span>New<span className="wide-only"> likes</span></span> : name}{id === 'new' && inbox.length > 0 && <b className="badge">{inbox.length}</b>}</a>)}</nav>
      <button className="btn alt motion" aria-pressed={moving} onClick={() => setMoving(!moving)}>Motion</button>
      <button className="btn alt wide-only" onClick={() => setShowLog(true)}>Activity</button>
      {DEMO ? <a className="btn" href={import.meta.env.BASE_URL}>Leave demo</a> : <>
        <button className="btn alt" onClick={refresh.run} disabled={refresh.busy || writes.busy}>{refresh.busy ? 'Refreshing' : 'Refresh'}</button>
        <button className="btn alt" disabled={refresh.busy || writes.busy} onClick={() => logOut().then(forgetSession)}>Log out</button></>}
    </div></header>
    <main>{ready ? <Page {...props} /> : <section className="short-hero"><div className="wrap"><div className="hero-text">
      {firstSync ? <FirstSync refresh={refresh} />
        : refresh.error ? <SetupHelp refresh={refresh} onLogIn={() => goToLogin(settings.clientId!)} />
        : <><h1>Your library by genre</h1>{notices}{songs && !refresh.busy && <p>No songs here yet. Like some songs in Spotify, then refresh.</p>}</>}
    </div></div><div id="horizon" /></section>}</main>
    <footer><p className="wrap dim"><button className="link" onClick={() => setShowLog(true)}>Activity</button> shows what you changed with Sortwave. Songs and playlists come from <a href="https://open.spotify.com" target="_blank" rel="noreferrer">Spotify</a>. Genres come from <a href="https://musicbrainz.org" target="_blank" rel="noreferrer">MusicBrainz</a> tags, under <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 3.0</a>.</p><SourceLinks /></footer>
    {showLog && <ActivityDialog onClose={() => setShowLog(false)} />}
    <div className="toasts"><WriteNotice writes={writes} onDetails={() => setShowLog(true)} /><GenreNotice onDetails={() => setShowLog(true)} /></div>
    <Tooltip />
  </GenreProvider>;
}

function Notices({ settings, refresh, hasPlaylists }: { settings: Partial<Settings>; refresh: Refresh; hasPlaylists: boolean }) {
  const loginEnds = (settings.loggedInAt ?? Date.now()) + LOGIN_LIFETIME_MS;
  const loginNeeded = refresh.problem === 'login';
  const logInAgain = <button className="btn alt" onClick={() => goToLogin(settings.clientId!)}>Log in again</button>;
  return <>
    {DEMO && <p className="demo-note">This is a demo with made-up songs. Change anything you like: it starts over when you reload.</p>}
    <p className="dim" role="status">{refresh.message}</p>
    {refresh.error && <div className="notice" role="alert"><span>{refresh.error}</span>{loginNeeded ? logInAgain : <button className="btn alt" onClick={refresh.run}>Try again</button>}</div>}
    {!loginNeeded && Date.now() > loginEnds - WEEK_MS && <div className="notice"><span>Your Spotify login ends soon. Your genre changes are kept when you log in again.</span>{logInAgain}</div>}
    {!DEMO && <ExportReminder unsaved={settings.unsavedGenres} />}
    {settings.playlistsMissing && !refresh.busy && <div className="notice"><span>Spotify returned no playlists.{hasPlaylists ? ' You see the ones from last time.' : ' If you have some, refresh or log in again.'}</span>{logInAgain}</div>}
  </>;
}
