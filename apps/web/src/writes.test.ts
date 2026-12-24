import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { SpotifyClient } from '@sortwave/spotify';
import { remove, rename, undoRemove } from './changes.ts';
import { db, removeOldData, saveSettings } from './db.ts';
import type { Song, Source } from './library.ts';
import { channelsOf, isOn, planSplit, type SplitChoices } from './split.ts';
import { freeName, planPlaylists, runWrites } from './writes.ts';

/** Keeps playlists like Spotify. failOn makes one request fail, before or after it took effect. */
class FakeSpotify {
  playlists: { id: string; name: string; description: string; uris: string[]; public: boolean }[] = [];
  posts = 0;
  failOn: { post: number; after: boolean } | null = null;

  private step<T>(work: () => T): T {
    const failing = this.failOn?.post === ++this.posts ? this.failOn : null;
    if (failing && !failing.after) throw new TypeError('offline');
    const result = work();
    if (failing) throw new TypeError('offline');
    return result;
  }
  async post(path: string, body: any): Promise<unknown> {
    return this.step(() => {
      if (path === '/me/playlists') {
        const playlist = { id: `p${this.playlists.length + 1}`, uris: [], ...body };
        this.playlists.push(playlist);
        return playlist;
      }
      const playlist = this.playlists.find(p => path === `/playlists/${p.id}/items`)!;
      if (body.uris.length > 100) throw new Error('too many');
      playlist.uris.splice(body.position, 0, ...body.uris);
      return { snapshot_id: `s${playlist.uris.length}` };
    });
  }
  async get(path: string): Promise<unknown> {
    return { total: this.playlists.find(p => path.startsWith(`/playlists/${p.id}/items`))!.uris.length };
  }
  async *pages() {
    yield { items: this.playlists };
  }
}
let fake: FakeSpotify;
const run = () => runWrites(fake as unknown as SpotifyClient, () => {});
const ids = (count: number, from = 0) => Array.from({ length: count }, (_, i) => `t${from + i}`);
const uris = (trackIds: string[]) => trackIds.map(id => `spotify:track:${id}`);

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  await saveSettings({ userId: 'me' });
  fake = new FakeSpotify();
});

test('creates private playlists in parts of 100 and stores them', async () => {
  await planPlaylists([{ name: 'A', trackIds: ids(250) }, { name: 'B', trackIds: ['x', 'x', 'y'] }, { name: 'Empty', trackIds: [] }]);
  expect((await run()).map(p => p.name)).toEqual(['A', 'B']);
  expect(fake.playlists.map(p => [p.name, p.public, p.uris])).toEqual([['A', false, uris(ids(250))], ['B', false, uris(['x', 'y'])]]);
  expect(await db.writeJobs.count()).toBe(0);
  expect(await db.playlistItems.where('playlistId').equals('p1').count()).toBe(250);
  expect((await db.playlists.get('p2'))!).toMatchObject({ name: 'B', ownerId: 'me', total: 2, snapshotId: 's2', itemsSnapshotId: 's2' });
});

test('goes on after a failure at any step, without duplicates', async () => {
  for (const after of [false, true]) {
    for (let post = 1; post <= 6; post++) {
      await Promise.all([db.writeJobs.clear(), db.playlists.clear(), db.playlistItems.clear()]);
      fake = new FakeSpotify();
      fake.failOn = { post, after };
      await planPlaylists([{ name: 'A', trackIds: ids(250) }, { name: 'B', trackIds: ids(3) }]);
      await expect(run()).rejects.toThrow('offline');
      await run();
      expect(fake.playlists.map(p => [p.name, p.uris]), `post ${post}, ${after ? 'after' : 'before'}`).toEqual([['A', uris(ids(250))], ['B', uris(ids(3))]]);
      expect(await db.writeJobs.count()).toBe(0);
    }
  }
});

test('gives each playlist a free name', async () => {
  await planPlaylists([{ name: 'A', trackIds: ['x'] }]);
  await run();
  await planPlaylists([{ name: 'A', trackIds: ['x'] }, { name: 'A', trackIds: ['y'] }]);
  expect((await run()).map(p => p.name)).toEqual(['A (2)', 'A (3)']);
  const long = 'x'.repeat(120);
  expect(freeName(long, new Set())).toHaveLength(100);
  expect(freeName(long, new Set(['x'.repeat(100)]))).toBe(`${'x'.repeat(96)} (2)`);
});

test('forgets playlists that were not created within a week', async () => {
  await planPlaylists([{ name: 'A', trackIds: ['x'] }], 1000);
  await removeOldData(1000 + 8 * 86_400_000);
  expect(await db.writeJobs.count()).toBe(0);
});

const song = (id: string, group: string | null, source: Source = 'track'): Song => ({
  track: { id, uri: '', name: id, isrc: null, artists: [], album: '', releaseYear: null }, liked: false, playlistIds: [], genre: group, group, source,
});
const songs = [
  ...ids(4).map(id => song(id, 'House')), ...ids(2, 10).map(id => song(id, 'Techno')), song('weak', 'House', 'inferred'), song('none', null, 'none'),
];
const plan = (more: Partial<SplitChoices> = {}, by: 'group' | 'family' = 'group') =>
  planSplit('Gym', channelsOf(songs, by), { switched: {}, leftOut: new Set(), includeWeak: false, ...more });

test('splits by genre, without small genres, weak guesses and unsorted songs', () => {
  expect(plan()).toEqual([{ name: 'Gym: House', trackIds: ids(4) }]);
  expect(plan({ includeWeak: true, leftOut: new Set(['t0']) })).toEqual([{ name: 'Gym: House', trackIds: ['t1', 't2', 't3', 'weak'] }]);
  expect(plan({ switched: { House: false, Techno: true } })).toEqual([{ name: 'Gym: Techno', trackIds: ids(2, 10) }]);
  expect(plan({}, 'family')).toEqual([{ name: 'Gym: House', trackIds: [...ids(4), ...ids(2, 10)] }]);
});

test('never switches on a channel without songs to move', () => {
  const [house] = channelsOf([song('a', 'House', 'name')], 'group');
  expect(isOn(house!, { switched: { House: true }, leftOut: new Set(), includeWeak: false })).toBe(false);
});

test('renames, removes and brings back a playlist with its songs', async () => {
  const calls: unknown[] = [];
  const client = {
    get: async () => ({ public: false }),
    put: async (...call: unknown[]) => { calls.push(['PUT', ...call]); },
    delete: async (...call: unknown[]) => { calls.push(['DELETE', ...call]); },
  } as unknown as SpotifyClient;
  await db.tracks.put(song('x', 'House').track);
  await planPlaylists([{ name: 'A', trackIds: ['x'] }]);
  const [created] = await run();
  await rename(client, created!, 'B');
  const playlist = (await db.playlists.get(created!.id))!;
  expect(playlist.name).toBe('B');

  const removed = await remove(client, playlist);
  expect(await db.playlists.count() + await db.playlistItems.count()).toBe(0);
  await db.tracks.clear(); // as a refresh does
  await undoRemove(client, removed);
  expect(await db.playlists.toArray()).toEqual([playlist]);
  expect(await db.playlistItems.count()).toBe(1);
  expect(await db.tracks.count()).toBe(1);

  const library = '/me/library?uris=spotify%3Aplaylist%3Ap1';
  expect(calls).toEqual([
    ['PUT', '/playlists/p1', { name: 'B' }], ['DELETE', library],
    ['PUT', library], ['PUT', '/playlists/p1', { public: false }],
  ]);
});
