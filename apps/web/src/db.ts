import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Level } from '@sortwave/genre';
import type { SpotifyPlaylist, SpotifyTrack } from '@sortwave/spotify';

export interface Liked { trackId: string; addedAt: string }
export interface Playlist extends SpotifyPlaylist {
  /** The version whose songs are stored. Null until they are read once. */
  itemsSnapshotId: string | null;
  /** Whether the user wants it in Sortwave. Missing until they choose: then only their own playlists count. */
  counted?: boolean;
  /** Spotify does not let some followed playlists be read. */
  unreadable: boolean;
}
export interface PlaylistItem { playlistId: string; position: number; trackId: string; addedAt: string }
/** Level is null when the genre file has nothing for the song. */
export interface GenreRow { trackId: string; level: Level | null; genres: string[]; /** Missing when it was looked up before countries were added. */ countries?: string[] }
export interface Override { key: string; genre: string }

/** One change that the user made with Sortwave. */
export interface Activity {
  id: number;
  at: number;
  kind: 'create' | 'add' | 'takeOut' | 'rename' | 'remove' | 'restore' | 'hide' | 'show' | 'skip' | 'unskip' | 'genre' | 'genreUndo';
  /** Empty when no playlist changed. */
  playlistId: string;
  /** Several names when more playlists were hidden or shown at once. The genre when a genre was set, empty when it went back to the one that was found. */
  playlistName: string;
  /** Only for a rename. */
  oldName: string;
  songs: { id: string; name: string; artists: string }[];
  count: number;
}

/** A new like that the user does not want to file. */
export interface Skipped { trackId: string }
/** The playlist the user last chose for a genre group in the inbox. */
export interface Destination { group: string; playlistId: string }

/** A playlist that is being created. Saved before each step, so that it can go on after a closed tab. */
export interface WriteJob {
  id: string;
  createdAt: number;
  name: string;
  trackIds: string[];
  /** True once Spotify was asked to create the playlist, even if no answer came. */
  started: boolean;
  playlistId: string | null;
  /** Which part of which playlist this is. Missing when it does not come from a split. */
  splitKey?: string;
}

/** The playlist that a split made, so that a later split can add to it. The key holds the split playlist and the genre. */
export interface Split { key: string; playlistId: string }

export interface Settings {
  clientId: string;
  refreshToken: string;
  /** What the user allowed at login. */
  scope: string;
  loggedInAt: number;
  userId: string;
  likedTotal: number;
  likedFullReadAt: number;
  syncedAt: number;
  /** Songs liked after this time show up in the inbox. */
  inboxSince: number;
  lastOpenedAt: number;
  genreFileVersion: string;
  playlistsMissing: boolean;
  /** Genres the user set since the last export. */
  unsavedGenres: number;
}

/** The demo has a database of its own, so it never touches a real library. */
export const DEMO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');

export const db = new Dexie(DEMO ? 'sortwave-demo' : 'sortwave') as Dexie & {
  tracks: EntityTable<SpotifyTrack, 'id'>;
  liked: EntityTable<Liked, 'trackId'>;
  playlists: EntityTable<Playlist, 'id'>;
  playlistItems: Table<PlaylistItem, [string, number]>;
  genres: EntityTable<GenreRow, 'trackId'>;
  overrides: EntityTable<Override, 'key'>;
  writeJobs: EntityTable<WriteJob, 'id'>;
  activity: EntityTable<Activity, 'id'>;
  skipped: EntityTable<Skipped, 'trackId'>;
  destinations: EntityTable<Destination, 'group'>;
  splits: EntityTable<Split, 'key'>;
  settings: Table<{ key: string; value: unknown }, string>;
};
db.version(1).stores({
  tracks: 'id',
  liked: 'trackId',
  playlists: 'id',
  playlistItems: '[playlistId+position], playlistId',
  genres: 'trackId',
  overrides: 'key',
  settings: 'key',
});
db.version(2).stores({ writeJobs: 'id, createdAt' });
db.version(3).stores({ skipped: 'trackId', destinations: 'group' });
db.version(4).stores({ activity: '++id' });
db.version(5).stores({ splits: 'key' });

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K] | undefined> {
  return (await db.settings.get(key))?.value as Settings[K] | undefined;
}

export async function saveSettings(values: Partial<Settings>): Promise<void> {
  await db.settings.bulkPut(Object.entries(values).map(([key, value]) => ({ key, value })));
}

/** Corrections survive a new release of the same recording, so they are kept by ISRC. */
export const overrideKey = (track: SpotifyTrack) => track.isrc ?? track.id;

/** Removes everything that came from Spotify. Keeps the client ID and the user's own genre corrections. */
export async function wipeLibrary(): Promise<void> {
  const spotifyTables = [db.tracks, db.liked, db.playlists, db.playlistItems, db.genres, db.writeJobs, db.skipped, db.destinations, db.activity, db.splits];
  await db.transaction('rw', [...spotifyTables, db.settings], async () => {
    for (const table of spotifyTables) await table.clear();
    await db.settings.where('key').noneOf(['clientId', 'refreshToken', 'scope', 'loggedInAt', 'lastOpenedAt', 'unsavedGenres']).delete();
  });
}

export async function logOut(): Promise<void> {
  await wipeLibrary();
  await db.settings.bulkDelete(['refreshToken', 'scope', 'loggedInAt']);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UNUSED_LIMIT_MS = 30 * DAY_MS;
const JOB_LIMIT_MS = 7 * DAY_MS;

export async function removeOldData(now = Date.now()): Promise<void> {
  const last = await getSetting('lastOpenedAt');
  if (last && now - last > UNUSED_LIMIT_MS) await wipeLibrary();
  await db.writeJobs.where('createdAt').below(now - JOB_LIMIT_MS).delete();
  await saveSettings({ lastOpenedAt: now });
}
