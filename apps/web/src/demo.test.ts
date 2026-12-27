import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { familyOf, groupOf } from '@sortwave/genre';
import { remove, undoRemove } from './changes.ts';
import { db } from './db.ts';
import { DEMO_GENRES, DemoSpotify, fillDemo, makeDemo } from './demo.ts';
import { fileSongs, undoFiling, type Filed } from './filing.ts';
import { newLikes } from './inbox.ts';
import { buildSongs } from './library.ts';
import { planPlaylists, runWrites } from './writes.ts';

const now = Date.parse('2026-12-26');

test('every demo genre has a main genre', () => {
  expect(DEMO_GENRES.map(([genre]) => genre).filter(genre => !familyOf(groupOf(genre) ?? ''))).toEqual([]);
});

test('the demo is the same on every visit and has new likes', () => {
  const demo = makeDemo(now);
  expect(makeDemo(now)).toEqual(demo);
  const songs = buildSongs(demo.tracks, demo.liked, demo.items, demo.genres, []);
  expect(newLikes(songs, new Set(demo.playlists.map(p => p.id)), new Set(), now - 30 * 24 * 60 * 60 * 1000)).toHaveLength(14);
});

test('every change works in the demo', async () => {
  await fillDemo(now);
  const client = new DemoSpotify();
  await planPlaylists([{ name: 'New', trackIds: ['demo-song-1', 'demo-song-2'] }]);
  const [created] = await runWrites(client, () => {});
  expect(created!.total).toBe(2);

  const filed: Filed[] = [];
  await fileSongs(client, created!, ['demo-song-2', 'demo-song-3'], done => filed.push(done));
  expect(filed.map(f => f.trackIds)).toEqual([['demo-song-3']]);
  await undoFiling(client, filed[0]!);
  expect(await db.playlistItems.where('playlistId').equals(created!.id).count()).toBe(2);

  const removed = await remove(client, created!);
  expect(await db.playlists.get(created!.id)).toBeUndefined();
  await undoRemove(client, removed);
  expect(await db.playlists.get(created!.id)).toBeDefined();

  await fillDemo(now);
  expect(await db.playlists.get(created!.id)).toBeUndefined();
  expect(await db.activity.count()).toBe(0);
});

test('every change updates the songs at once, without a refresh', async () => {
  await fillDemo(now);
  const client = new DemoSpotify();
  const count = async () => buildSongs(await db.tracks.toArray(), await db.liked.toArray(), await db.playlistItems.toArray(), await db.genres.toArray(), []).length;
  const before = await count();
  const playlist = (await db.playlists.toArray()).find(p => p.name === 'Road trip')!;
  const used = new Set([...await db.liked.toArray(), ...(await db.playlistItems.toArray()).filter(i => i.playlistId !== playlist.id)].map(i => i.trackId));

  const removed = await remove(client, playlist);
  expect(used.size).toBeLessThan(before);
  expect(await count()).toBe(used.size);
  const gone = removed.items.map(i => i.trackId).find(id => !used.has(id))!;
  await undoRemove(client, removed);
  expect(await count()).toBe(before);

  // A song that is only in the playlist it was just added to leaves again with undo.
  await remove(client, playlist);
  const filed: Filed[] = [];
  await fileSongs(client, (await db.playlists.toArray())[0]!, [gone], done => filed.push(done));
  expect(await count()).toBe(used.size + 1);
  await undoFiling(client, filed[0]!);
  expect(await count()).toBe(used.size);
});
