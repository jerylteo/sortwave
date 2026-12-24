import { removePlaylist, renamePlaylist, restorePlaylist, type SpotifyClient, type SpotifyTrack } from '@sortwave/spotify';
import { logActivity } from './activity.ts';
import { db, getSetting, type GenreRow, type Playlist, type PlaylistItem } from './db.ts';

/** What undo needs. It lives in memory only. */
export interface Removed {
  playlist: Playlist;
  wasPrivate: boolean;
  items: PlaylistItem[];
  /** A refresh drops songs that are in no other list, so keep a copy. */
  tracks: SpotifyTrack[];
  genres: GenreRow[];
}

export async function rename(client: SpotifyClient, playlist: Playlist, name: string): Promise<void> {
  await renamePlaylist(client, playlist.id, name);
  await db.playlists.update(playlist.id, { name });
  await logActivity('rename', { id: playlist.id, name }, [], playlist.name);
}

export async function remove(client: SpotifyClient, playlist: Playlist): Promise<Removed> {
  const { wasPrivate } = await removePlaylist(client, playlist.id);
  const removed = await db.transaction('rw', db.playlists, db.playlistItems, db.tracks, db.genres, async () => {
    const items = await db.playlistItems.where('playlistId').equals(playlist.id).toArray();
    const trackIds = items.map(i => i.trackId);
    const tracks = await db.tracks.where('id').anyOf(trackIds).toArray();
    const genres = await db.genres.where('trackId').anyOf(trackIds).toArray();
    await db.playlists.delete(playlist.id);
    await db.playlistItems.where('playlistId').equals(playlist.id).delete();
    return { playlist, wasPrivate, items, tracks, genres };
  });
  await logActivity('remove', playlist, removed.items.map(i => i.trackId));
  return removed;
}

export async function undoRemove(client: SpotifyClient, { playlist, wasPrivate, items, tracks, genres }: Removed): Promise<void> {
  const own = playlist.ownerId === await getSetting('userId');
  await restorePlaylist(client, playlist.id, own && wasPrivate);
  await db.transaction('rw', db.playlists, db.playlistItems, db.tracks, db.genres, async () => {
    await db.playlists.put(playlist);
    await db.playlistItems.bulkPut(items);
    await db.tracks.bulkPut(tracks);
    await db.genres.bulkPut(genres);
  });
  await logActivity('restore', playlist, items.map(i => i.trackId));
}
