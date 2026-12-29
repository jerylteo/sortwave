import {
  getPlaylistItems, getPlaylists, getUserId, likedSongs, SpotifyError,
  type SavedTrack, type SpotifyClient,
} from '@sortwave/spotify';
import { db, getSetting, saveSettings, wipeLibrary, type Playlist } from './db.ts';
import { number } from './format.ts';
import { isCounted } from './lists.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** The inbox starts with the likes of the last 30 days, not the whole library. */
const INBOX_START_MS = 30 * DAY_MS;
/** Done is a share from 0 to 1, when it is known. */
export type Report = (message: string, done?: number) => void;

/** Viewed playlists are read even when they do not count. */
export async function syncLibrary(client: SpotifyClient, report: Report, now = Date.now(), viewed: ReadonlySet<string> = new Set()): Promise<void> {
  const userId = await getUserId(client);
  const previous = await getSetting('userId');
  if (previous && previous !== userId) await wipeLibrary();
  await saveSettings({ userId });
  if (!await getSetting('inboxSince')) await saveSettings({ inboxSince: now - INBOX_START_MS });

  await syncLiked(client, report, now);
  await syncPlaylists(client, report, userId, viewed);
  await removeUnusedTracks();
  await saveSettings({ syncedAt: now });
}

const likedRows = (items: SavedTrack[]) => items.map(i => ({ trackId: i.track.id, addedAt: i.addedAt }));

async function syncLiked(client: SpotifyClient, report: Report, now: number): Promise<void> {
  const lastFullRead = await getSetting('likedFullReadAt');
  if (lastFullRead && now - lastFullRead < DAY_MS && await addNewLiked(client)) return;

  const all: SavedTrack[] = [];
  let read = 0, total = 0;
  for await (const page of likedSongs(client)) {
    all.push(...page.items);
    read += page.count;
    total = page.total;
    report(`Reading liked songs: ${number(read)} of ${number(total)}`, total ? read / total : 1);
  }
  await db.transaction('rw', db.tracks, db.liked, db.settings, async () => {
    await db.tracks.bulkPut(all.map(i => i.track));
    await db.liked.clear();
    await db.liked.bulkPut(likedRows(all));
    await saveSettings({ likedTotal: total, likedFullReadAt: now });
  });
}

/** Reads down to the first song already stored. False when the totals show that songs were also removed. */
async function addNewLiked(client: SpotifyClient): Promise<boolean> {
  const stored = new Map((await db.liked.toArray()).map(l => [l.trackId, l.addedAt]));
  const oldTotal = await getSetting('likedTotal') ?? 0;
  const fresh: SavedTrack[] = [];
  for await (const page of likedSongs(client)) {
    const known = page.items.findIndex(i => stored.get(i.track.id) === i.addedAt);
    fresh.push(...(known < 0 ? page.items : page.items.slice(0, known)));
    if (known < 0) continue;
    if (oldTotal + fresh.length !== page.total) return false;
    await db.transaction('rw', db.tracks, db.liked, db.settings, async () => {
      await db.tracks.bulkPut(fresh.map(i => i.track));
      await db.liked.bulkPut(likedRows(fresh));
      await saveSettings({ likedTotal: page.total });
    });
    return true;
  }
  return false;
}

async function syncPlaylists(client: SpotifyClient, report: Report, userId: string, viewed: ReadonlySet<string>): Promise<void> {
  report('Reading playlists');
  const live = await getPlaylists(client);
  // Spotify has answered with an empty list for an account that has playlists, so never delete on that answer.
  await saveSettings({ playlistsMissing: live.length === 0 });
  if (!live.length) return;

  const merged = await db.transaction('rw', db.playlists, db.playlistItems, async () => {
    const stored = new Map((await db.playlists.toArray()).map(p => [p.id, p]));
    const merged: Playlist[] = live.map(p => {
      const old = stored.get(p.id);
      return { ...p, itemsSnapshotId: old?.itemsSnapshotId ?? null, unreadable: old?.unreadable ?? false, counted: old?.counted };
    });
    const gone = [...stored.keys()].filter(id => !live.some(p => p.id === id));
    await db.playlists.bulkPut(merged);
    await db.playlists.bulkDelete(gone);
    await db.playlistItems.where('playlistId').anyOf(gone).delete();
    return merged;
  });

  // Followed playlists that do not count can hold thousands of songs, so leave them unread until they are looked at.
  // The user's own are always read, because New likes and splits look at them.
  const changed = merged.filter(p => p.itemsSnapshotId !== p.snapshotId && (p.ownerId === userId || isCounted(p, userId) || viewed.has(p.id)));
  for (const [i, playlist] of changed.entries()) {
    report(`Reading playlist ${i + 1} of ${changed.length}: ${playlist.name}`, i / changed.length);
    await syncPlaylistItems(client, playlist);
  }
}

export async function syncPlaylistItems(client: SpotifyClient, playlist: Playlist): Promise<void> {
  let items: SavedTrack[] = [];
  let unreadable = false;
  try {
    items = await getPlaylistItems(client, playlist.id);
  } catch (error) {
    if (!(error instanceof SpotifyError) || ![403, 404].includes(error.status)) throw error;
    unreadable = true;
  }
  await db.transaction('rw', db.tracks, db.playlists, db.playlistItems, async () => {
    await db.tracks.bulkPut(items.map(i => i.track));
    await db.playlistItems.where('playlistId').equals(playlist.id).delete();
    await db.playlistItems.bulkPut(items.map((i, position) => ({ playlistId: playlist.id, position, trackId: i.track.id, addedAt: i.addedAt })));
    await db.playlists.update(playlist.id, { snapshotId: playlist.snapshotId, itemsSnapshotId: playlist.snapshotId, unreadable });
  });
}

async function removeUnusedTracks(): Promise<void> {
  await db.transaction('rw', db.tracks, db.liked, db.playlistItems, db.genres, async () => {
    const used = new Set(await db.liked.toCollection().primaryKeys());
    await db.playlistItems.each(item => { used.add(item.trackId); });
    const unused = (await db.tracks.toCollection().primaryKeys()).filter(id => !used.has(id));
    await db.tracks.bulkDelete(unused);
    await db.genres.bulkDelete(unused);
  });
}
