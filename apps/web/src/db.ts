import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Level } from '@sortwave/genre';
import type { SpotifyPlaylist, SpotifyTrack } from '@sortwave/spotify';

export interface Liked { trackId: string; addedAt: string }
export interface Playlist extends SpotifyPlaylist {
  /** The version whose songs are stored. Null until they are read once. */
  itemsSnapshotId: string | null;
  /** Spotify does not let some followed playlists be read. */
  unreadable: boolean;
}
export interface PlaylistItem { playlistId: string; position: number; trackId: string; addedAt: string }
/** Level is null when the genre file has nothing for the song. */
export interface GenreRow { trackId: string; level: Level | null; genres: string[] }
export interface Override { key: string; genre: string }

export interface Settings {
  clientId: string;
  refreshToken: string;
  loggedInAt: number;
  userId: string;
  likedTotal: number;
  likedFullReadAt: number;
  syncedAt: number;
  lastOpenedAt: number;
  genreFileVersion: string;
  playlistsMissing: boolean;
}

export const db = new Dexie('sortwave') as Dexie & {
  tracks: EntityTable<SpotifyTrack, 'id'>;
  liked: EntityTable<Liked, 'trackId'>;
  playlists: EntityTable<Playlist, 'id'>;
  playlistItems: Table<PlaylistItem, [string, number]>;
  genres: EntityTable<GenreRow, 'trackId'>;
  overrides: EntityTable<Override, 'key'>;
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
  const spotifyTables = [db.tracks, db.liked, db.playlists, db.playlistItems, db.genres];
  await db.transaction('rw', [...spotifyTables, db.settings], async () => {
    for (const table of spotifyTables) await table.clear();
    await db.settings.where('key').noneOf(['clientId', 'refreshToken', 'loggedInAt', 'lastOpenedAt']).delete();
  });
}

export async function logOut(): Promise<void> {
  await wipeLibrary();
  await db.settings.bulkDelete(['refreshToken', 'loggedInAt']);
}

const UNUSED_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;

export async function wipeIfUnused(now = Date.now()): Promise<void> {
  const last = await getSetting('lastOpenedAt');
  if (last && now - last > UNUSED_LIMIT_MS) await wipeLibrary();
  await saveSettings({ lastOpenedAt: now });
}
