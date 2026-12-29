import { useLiveQuery } from 'dexie-react-hooks';
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LOGIN_LIFETIME_MS, type SpotifyTrack } from '@sortwave/spotify';
import { ActivityDialog } from './ActivityDialog.tsx';
import { Brand } from './App.tsx';
import { ChoosePlaylistsDialog } from './ChoosePlaylistsDialog.tsx';
import { Backdrop } from './Backdrop.tsx';
import { ExportReminder } from './CorrectionsBar.tsx';
import { db, DEMO, logOut, type GenreRow, type Liked, type Override, type Playlist, type PlaylistItem, type Settings } from './db.ts';
import { FirstSync, SetupHelp } from './FirstSync.tsx';
import { number, playlistCount } from './format.ts';
import { GenreNotice, GenreProvider } from './GenreNotice.tsx';
import { newLikes } from './inbox.ts';
import { buildSongs, familyColor, FOLLOWED, NO_FILTERS, pickFamily, withoutGonePlace, type Filters, type Song } from './library.ts';
import { LibraryPage } from './LibraryPage.tsx';
import { isCounted, isOffered, listsOf } from './lists.ts';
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

type Stored = [tracks: SpotifyTrack[], liked: Liked[], items: PlaylistItem[], genres: GenreRow[], overrides: Override[], playlists: Playlist[]];
const songsOf = ([tracks, liked, items, genres, overrides, playlists]: Stored, userId: string | undefined, viewed?: ReadonlySet<string>) =>
  buildSongs(tracks, liked, items, genres, overrides, listsOf(playlists, userId, viewed));
const NO_PLAYLISTS: Playlist[] = [];

export interface PageProps {
  songs: Song[];
  /** The ones that count in Sortwave, and the ones that are looked at now. */
  playlists: Playlist[];
  /** The ones to filter by. Followed playlists are there even when they do not count. */
  places: Playlist[];
  /** Songs of the playlists that are looked at are still being read. */
  loading: boolean;
  everyPlaylist: Playlist[];
  onChoosePlaylists: () => void;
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
  const [choosing, setChoosing] = useState(false);
  const [chosen, setFilters] = useSessionState<Filters>('filters', NO_FILTERS);
  const [moving, setMoving] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const everyPlaylist = useLiveQuery(() => db.playlists.toArray(), []) ?? NO_PLAYLISTS;
  const { userId } = settings;
  const places = useMemo(() => everyPlaylist.filter(p => isOffered(p, userId)), [everyPlaylist, userId]);
  const filters = useMemo(() => withoutGonePlace(chosen, places, userId), [chosen, places, userId]);
  /** Playlists that are looked at although they do not count. */
  const place = page === 'playlists' ? detail : page === 'new' ? '' : filters.place;
  const viewed = useMemo(() => places.filter(p => !isCounted(p, userId) && (place === FOLLOWED || place === p.id)), [places, place, userId]);
  const playlists = useMemo(() => places.filter(p => isCounted(p, userId) || viewed.includes(p)), [places, viewed, userId]);
  const stored = useLiveQuery(() => db.transaction('r', [db.tracks, db.liked, db.playlistItems, db.genres, db.overrides, db.playlists], () =>
    Promise.all([db.tracks.toArray(), db.liked.toArray(), db.playlistItems.toArray(), db.genres.toArray(), db.overrides.toArray(), db.playlists.toArray()])), []);
  const songs = useMemo(() => stored && songsOf(stored, userId), [stored, userId]);
  const viewedIds = viewed.map(p => p.id).join();
  const viewedSongs = useMemo(() => stored && viewedIds ? songsOf(stored, userId, new Set(viewedIds.split(','))) : songs, [stored, songs, userId, viewedIds]);

  // Read what is looked at. Each version is only tried once, so that a playlist that cannot be read does not repeat this forever.
  const unread = viewed.filter(p => p.itemsSnapshotId !== p.snapshotId).map(p => `${p.id} ${p.snapshotId}`).join();
  const tried = useRef('');
  useEffect(() => {
    if (refresh.error) tried.current = ''; // so that Try again reads them
    if (!unread || refresh.busy || refresh.error || tried.current === unread) return;
    tried.current = unread;
    refresh.runFor(new Set(viewedIds.split(',')));
  }, [unread, refresh.busy, refresh.error]);

  useEffect(() => {
    scrollTo(0, 0);
    document.title = `${PAGES[page]} - Sortwave`;
  }, [page]);

  const notices = <Notices settings={settings} refresh={refresh} playlists={everyPlaylist} onChoosePlaylists={() => setChoosing(true)} />;
  const family = filters.genre && pickFamily(filters.genre);
  const shownSongs = useDeferredValue(songs) ?? NO_SONGS;
  const pageSongs = useDeferredValue(viewedSongs) ?? NO_SONGS;
  const skipped = useLiveQuery(() => db.skipped.toCollection().primaryKeys(), []);
  const inbox = useMemo(() => settings.inboxSince && skipped
    ? newLikes(shownSongs, listsOf(everyPlaylist, userId).own, new Set(skipped), settings.inboxSince)
    : [], [shownSongs, everyPlaylist, skipped, settings.inboxSince, userId]);
  const props: PageProps = { songs: pageSongs, playlists, places, loading: !!viewedIds && refresh.busy, everyPlaylist, onChoosePlaylists: () => setChoosing(true), inbox, filters, moving, notices, writes, detail, onChange: next => setFilters({ ...filters, ...next }) };
  const waiting = (list: Song[]) => list.every(s => s.source === 'waiting');
  // Until the genres of the first songs are here, every chart would say that nothing has a genre.
  const firstSync = !refresh.error && !!songs && (waiting(songs) ? refresh.busy || songs.length > 0 : shownSongs.length > 0 && waiting(shownSongs));
  const ready = !!songs?.length && !firstSync;
  const Page = { mix: MixPage, library: LibraryPage, playlists: PlaylistsPage, new: NewLikesPage }[page];

  async function choose(counted: Map<string, boolean>) {
    await writes.choose(counted);
    // Playlists that did not count may never have been read.
    if (everyPlaylist.some(p => counted.get(p.id) && p.itemsSnapshotId !== p.snapshotId)) refresh.run();
  }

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
    {choosing && <ChoosePlaylistsDialog playlists={everyPlaylist} userId={userId} busy={refresh.busy || writes.busy} onSave={choose} onClose={() => setChoosing(false)} />}
    {showLog && <ActivityDialog onClose={() => setShowLog(false)} />}
    <div className="toasts"><WriteNotice writes={writes} onDetails={() => setShowLog(true)} /><GenreNotice onDetails={() => setShowLog(true)} /></div>
    <Tooltip />
  </GenreProvider>;
}

interface NoticesProps { settings: Partial<Settings>; refresh: Refresh; /** Also the ones that do not count. */ playlists: Playlist[]; onChoosePlaylists: () => void }

function Notices({ settings, refresh, playlists, onChoosePlaylists }: NoticesProps) {
  const leftOut = playlists.filter(p => !isCounted(p, settings.userId)).length;
  const loginEnds = (settings.loggedInAt ?? Date.now()) + LOGIN_LIFETIME_MS;
  const loginNeeded = refresh.problem === 'login';
  const logInAgain = <button className="btn alt" onClick={() => goToLogin(settings.clientId!)}>Log in again</button>;
  return <>
    {DEMO && <p className="demo-note">This is a demo with made-up songs. Change anything you like: it starts over when you reload.</p>}
    {leftOut > 0 && <p className="dim">Counts your liked songs and {number(playlists.length - leftOut)} of {playlistCount(playlists.length)}. <button className="link" onClick={onChoosePlaylists}>Choose playlists</button></p>}
    <p className="dim" role="status">{refresh.message}</p>
    {refresh.error && <div className="notice" role="alert"><span>{refresh.error}</span>{loginNeeded ? logInAgain : <button className="btn alt" onClick={refresh.run}>Try again</button>}</div>}
    {!loginNeeded && Date.now() > loginEnds - WEEK_MS && <div className="notice"><span>Your Spotify login ends soon. Your genre changes are kept when you log in again.</span>{logInAgain}</div>}
    {!DEMO && <ExportReminder unsaved={settings.unsavedGenres} />}
    {settings.playlistsMissing && !refresh.busy && <div className="notice"><span>Spotify returned no playlists.{playlists.length ? ' You see the ones from last time.' : ' If you have some, refresh or log in again.'}</span>{logInAgain}</div>}
  </>;
}
