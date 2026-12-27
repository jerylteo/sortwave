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
