import { ADD_LIMIT, addSongs, getSnapshot, removeSongs, type SpotifyClient } from '@sortwave/spotify';
import { logActivity } from './activity.ts';
import { db, type Playlist } from './db.ts';
import { syncPlaylistItems } from './sync.ts';

/** Songs that were added to a playlist, which undo takes out again. */
export interface Filed { playlist: Playlist; trackIds: string[] }

const parts = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / ADD_LIMIT) }, (_, i) => ids.slice(i * ADD_LIMIT, (i + 1) * ADD_LIMIT));

/** Adds the songs that the playlist does not have yet. Calls onAdded after each request that worked. */
export async function fileSongs(client: SpotifyClient, playlist: Playlist, trackIds: string[], onAdded: (filed: Filed) => void): Promise<void> {
  // The stored songs can be old, and an earlier request can have worked although its answer got lost.
  const snapshotId = await getSnapshot(client, playlist.id);
  const stored = await db.playlists.get(playlist.id);
  if (stored?.itemsSnapshotId !== snapshotId) await syncPlaylistItems(client, { ...playlist, snapshotId });
  const items = await db.playlistItems.where('playlistId').equals(playlist.id).toArray();
  const present = new Set(items.map(i => i.trackId));
  let position = Math.max(-1, ...items.map(i => i.position)) + 1;

  for (const part of parts([...new Set(trackIds)].filter(id => !present.has(id)))) {
    const newSnapshotId = await addSongs(client, playlist.id, part);
    const addedAt = new Date().toISOString();
    await db.transaction('rw', db.playlists, db.playlistItems, async () => {
      await db.playlistItems.bulkPut(part.map(trackId => ({ playlistId: playlist.id, position: position++, trackId, addedAt })));
      await storeSnapshot(playlist.id, newSnapshotId, part.length);
    });
    await logActivity('add', playlist, part);
    onAdded({ playlist, trackIds: part });
  }
}

export async function undoFiling(client: SpotifyClient, { playlist, trackIds }: Filed): Promise<void> {
  const snapshotId = await removeSongs(client, playlist.id, trackIds);
  await db.transaction('rw', db.playlists, db.playlistItems, async () => {
    const removed = await db.playlistItems.where('playlistId').equals(playlist.id).and(i => trackIds.includes(i.trackId)).delete();
    await storeSnapshot(playlist.id, snapshotId, -removed);
  });
  await logActivity('takeOut', playlist, trackIds);
}

const storeSnapshot = (id: string, snapshotId: string, added: number) =>
  db.playlists.where('id').equals(id).modify(p => { Object.assign(p, { snapshotId, itemsSnapshotId: snapshotId, total: p.total + added }); });
