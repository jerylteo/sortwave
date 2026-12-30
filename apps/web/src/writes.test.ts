import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { SpotifyClient } from '@sortwave/spotify';
import { describe, logActivity, setSkipped } from './activity.ts';
import { fileSongs, undoFiling, type Filed } from './filing.ts';
import { isSure, newLikes, suggester } from './inbox.ts';
import { exportCorrections, importCorrections, undoImport } from './corrections.ts';
import { remove, rename, undoRemove } from './changes.ts';
import { db, getSetting, removeOldData, saveSettings } from './db.ts';
import type { GenrePick, Song, Source } from './library.ts';
import { songsThatFit } from './fits.ts';
import { changeGenre, joinChanges, othersByArtist, undoGenre } from './genreChanges.ts';
import { cardsOf, channelsOf, countOn, isOn, matchEarlier, planSplit, shownCards, songsIn, switchAll, type SplitChoices } from './split.ts';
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

test('a later split adds to the playlists of an earlier one', async () => {
  const item = (group: string, trackIds: string[]) => ({ name: `Gym: ${group}`, trackIds, splitKey: `g|${group}` });
  await planPlaylists([item('House', ['a', 'b']), item('Techno', ['c'])]);
  const made = await run();
  const links = await db.splits.toArray();
  expect(links).toEqual([{ key: 'g|House', playlistId: 'p1' }, { key: 'g|Techno', playlistId: 'p2' }]);

  const inLists = (id: string, ...playlistIds: string[]) => ({ ...song(id, 'House'), playlistIds });
  const library = [inLists('a', 'p1'), inLists('b', 'p1'), inLists('new'), inLists('c', 'p2')];
  const next = [item('House', ['a', 'b', 'new']), item('Techno', ['c']), item('Trance', ['x'])];
  const own = [{ ...made[0]!, name: 'My house' }, made[1]!];
  const result = matchEarlier(next, links, own, library);
  expect(result.create.map(p => p.name)).toEqual(['Gym: Trance']);
  expect(result.update.map(u => [u.playlist.id, u.trackIds])).toEqual([['p1', ['new']], ['p2', []]]);
  // A split playlist that does not count is still found, with the songs it has.
  const hidden = library.map(s => ({ ...s, playlistIds: [], leftOutIds: s.playlistIds }));
  expect(matchEarlier(next, links, own, hidden).update).toEqual(result.update);
  // Without links, only the name can tell.
  expect(matchEarlier(next, [], own, library).update.map(u => u.playlist.id)).toEqual(['p2']);
});

test('sets a genre for the other songs of an artist, and undoes it as one', async () => {
  const by = (id: string, source: Source, artist = 'A'): Song => {
    const s = song(id, 'House', source);
    return { ...s, track: { ...s.track, artists: [{ id: null, name: artist }] } };
  };
  const library = [by('1', 'artist'), by('2', 'name'), by('3', 'none'), by('4', 'track'), by('5', 'you'), by('6', 'artist', 'B')];
  await db.tracks.bulkPut(library.map(s => s.track));
  await db.overrides.put({ key: '5', genre: 'jazz' });
  const others = othersByArtist(library, library[0]!.track);
  expect(others.map(s => s.track.id)).toEqual(['2', '3']);

  const first = await changeGenre([library[0]!.track], 'techno');
  const both = joinChanges(first, await changeGenre(others.map(s => s.track), 'techno'));
  expect(await db.overrides.count()).toBe(4);
  expect(await getSetting('unsavedGenres')).toBe(3);
  await undoGenre(both);
  expect(await db.overrides.toArray()).toEqual([{ key: '5', genre: 'jazz' }]);
  expect(await getSetting('unsavedGenres')).toBe(0);

  const back = await changeGenre([library[4]!.track], null);
  expect(await db.overrides.count()).toBe(0);
  await undoGenre(back);
  expect(await db.overrides.count()).toBe(1);
  expect((await db.activity.toArray()).map(describe)).toEqual([
    'Set the genre of 1 to Techno', 'Set the genre of 2 songs to Techno', 'Undid the genre change of 3 songs',
    'Went back to the genre that was found for 5', 'Undid the genre change of 5',
  ]);
});

test('suggests songs of the same genre and artist for a playlist', () => {
  const inside = ids(6).map(id => ({ ...song(id, id < 't5' ? 'House' : 'Jazz'), playlistIds: ['p'] }));
  const deep = { ...song('deep', 'House'), genre: 'deep house' };
  const copy = { ...song('copy', 'House'), track: { ...song('copy', 'House').track, name: 't1' } };
  const library = [...inside, deep, song('exact', 'House'), song('weak', 'House', 'name'), song('rock', 'Rock'), copy];
  expect(songsThatFit(library, 'p').map(s => s.track.id)).toEqual(['exact', 'deep']);
  expect(songsThatFit(library, 'empty')).toEqual([]);
});

test('forgets playlists that were not created within a week', async () => {
  await planPlaylists([{ name: 'A', trackIds: ['x'] }], 1000);
  await removeOldData(1000 + 8 * 86_400_000);
  expect(await db.writeJobs.count()).toBe(0);
});

const song = (id: string, group: string | null, source: Source = 'track'): Song => ({
  track: { id, uri: '', name: id, isrc: null, artists: [], album: '', releaseYear: null }, liked: false, likedAt: null, countries: [], playlistIds: [], ownIds: [], leftOutIds: [], addedTo: new Map(), genre: group?.toLowerCase() ?? null, group, source,
});
const songs = [
  ...ids(4).map(id => song(id, 'House')), ...ids(2, 10).map(id => song(id, 'Techno')), song('weak', 'House', 'inferred'), song('none', null, 'none'),
];
const plan = (more: Partial<SplitChoices> = {}) =>
  planSplit({ id: 'g', name: 'Gym' }, channelsOf(songs), { switched: {}, leftOut: new Set(), includeWeak: false, ...more });

test('splits by genre, without small genres, weak guesses and unsorted songs', () => {
  expect(plan()).toEqual([{ name: 'Gym: House', trackIds: ids(4), splitKey: 'g|family|House' }]);
  expect(plan({ includeWeak: true, leftOut: new Set(['t0']) })).toEqual([{ name: 'Gym: House', trackIds: ['t1', 't2', 't3', 'weak'], splitKey: 'g|family|House' }]);
  expect(plan({ switched: { 'family|House': false, 'family|Techno': true } })).toEqual([{ name: 'Gym: Techno', trackIds: ids(2, 10), splitKey: 'g|family|Techno' }]);
  const trance = ['trance', 'psytrance', 'full-on', 'full-on'].map((genre, i) => ({ ...song(`${genre}${i}`, i ? 'Psytrance' : 'Trance'), genre }));
  const names = (...opened: GenrePick[]) => channelsOf(trance, opened).map(c => `${c.key} ${c.songs.length}`);
  expect(names()).toEqual(['family|Trance 4']);
  expect(names({ kind: 'family', id: 'Trance' })).toEqual(['group|Psytrance 3', 'exact|trance 1']);
  expect(names({ kind: 'family', id: 'Trance' }, { kind: 'group', id: 'Psytrance' })).toEqual(['genre|full-on 2', 'exact|psytrance 1', 'exact|trance 1']);
});

test('a card counts the playlists it was split into', () => {
  const trance = ['trance', 'trance', 'trance', 'psytrance', 'full-on'].map((genre, i) => ({ ...song(`${genre}${i}`, i > 2 ? 'Psytrance' : 'Trance'), genre }));
  const family: GenrePick = { kind: 'family', id: 'Trance' };
  const start: SplitChoices = { switched: {}, leftOut: new Set(), includeWeak: false };
  const [whole] = cardsOf(trance, null, []);
  expect(countOn(whole!, start)).toEqual({ on: 1, of: 1 });
  const [parted] = cardsOf(trance, null, [family]);
  expect(countOn(parted!, start)).toEqual({ on: 1, of: 2 });
  expect(countOn(parted!, switchAll(parted!.channels, true, start))).toEqual({ on: 2, of: 2 });
  expect(cardsOf(trance, family, [family]).map(c => c.key)).toEqual(['exact|trance', 'group|Psytrance']);
});

test('lists the songs of every genre picked on the desk, in the order of the playlist', () => {
  const make = (id: string, group: string) => song(id, group);
  const list = [make('1', 'Trance'), make('2', 'Disco'), make('3', 'Trance'), make('4', 'Rock')];
  const cards = cardsOf(list, null, []);
  const ids = (shown: string[] | null) => songsIn(shownCards(cards, shown), list).map(s => s.track.id);
  const key = (id: string) => cards.find(c => c.songs.some(s => s.track.id === id))!.key;
  expect(ids(null)).toEqual(['1', '3']);
  expect(ids([key('2'), key('1')])).toEqual(['1', '2', '3']);
  expect(ids([])).toEqual(['1', '2', '3', '4']);
  expect(ids(['gone'])).toEqual(['1', '3']);
});

test('skipping a new like can be undone and shows in the log', async () => {
  await db.tracks.put(song('x', 'House').track);
  await setSkipped('x', true);
  expect(await db.skipped.count()).toBe(1);
  await setSkipped('x', false);
  expect(await db.skipped.count()).toBe(0);
  expect((await db.activity.toArray()).map(describe)).toEqual(['Skipped x', 'Put x back in New likes']);
});

test('never switches on a channel without songs to move', () => {
  const [house] = channelsOf([song('a', 'House', 'name')]);
  expect(isOn(house!, { switched: { 'family|House': true }, leftOut: new Set(), includeWeak: false })).toBe(false);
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

  expect((await db.activity.toArray()).map(describe)).toEqual(['Created A with 1 song', 'Renamed A to B']);
  expect((await db.activity.toArray())[0]!.songs).toEqual([{ id: 'x', name: 'x', artists: '' }]);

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

test('files songs once, also when the first answer got lost, and undoes it', async () => {
  let live = ['a'], snapshot = 's1', loseAnswer = true;
  const client = {
    get: async () => ({ snapshot_id: snapshot }),
    async *pages() { yield { items: live.map(id => ({ added_at: '', item: { id, uri: '', type: 'track', name: id, artists: [], album: { name: '' } } })), total: live.length }; },
    post: async (_: string, body: { uris: string[] }) => {
      live.push(...body.uris.map(u => u.split(':')[2]!));
      snapshot = 's2';
      if (loseAnswer) throw new TypeError('offline');
      return { snapshot_id: snapshot };
    },
    delete: async (_: string, body: { items: { uri: string }[] }) => {
      live = live.filter(id => !body.items.some(i => i.uri === `spotify:track:${id}`));
      return { snapshot_id: 's3' };
    },
  } as unknown as SpotifyClient;
  const playlist = { id: 'p', name: 'P', ownerId: 'me', collaborative: false, snapshotId: 's1', itemsSnapshotId: 's0', unreadable: false, total: 1 };
  await db.playlists.put(playlist);
  const filed: Filed[] = [];
  const file = (ids: string[]) => fileSongs(client, playlist, ids, f => filed.push(f));
  await expect(file(['a', 'b'])).rejects.toThrow('offline');
  loseAnswer = false;
  await file(['a', 'b']);
  expect(live).toEqual(['a', 'b']);
  expect(filed).toEqual([]);
  await file(['b', 'c']);
  expect(live).toEqual(['a', 'b', 'c']);
  expect(filed.map(f => f.trackIds)).toEqual([['c']]);
  await undoFiling(client, filed[0]!);
  expect(live).toEqual(['a', 'b']);
  expect((await db.playlistItems.toArray()).map(i => i.trackId)).toEqual(['a', 'b']);
  expect(await db.playlists.get('p')).toMatchObject({ snapshotId: 's3', itemsSnapshotId: 's3' });
});

test('the inbox holds recent likes outside your own playlists', () => {
  const like = (id: string, day: string, playlistIds: string[] = []): Song => ({ ...song(id, 'House'), liked: true, likedAt: `2026-12-${day}T00:00:00Z`, playlistIds });
  const all = [like('old', '01'), like('new', '20'), like('newer', '21', ['followed']), like('filed', '20', ['own']), like('skipped', '20'), song('unliked', 'House'),
    { ...like('filed where it does not count', '20'), leftOutIds: ['own'] }];
  expect(newLikes(all, new Set(['own']), new Set(['skipped']), Date.UTC(2026, 11, 10)).map(s => s.track.id)).toEqual(['newer', 'new']);
});

test('suggests a playlist by your last choice, then genre, then family', () => {
  const inPlaylist = (id: string, group: string, count: number) => ids(count).map(t => ({ ...song(`${id}${group}${t}`, group), playlistIds: [id] }));
  const library = [...inPlaylist('techno', 'Techno', 4), ...inPlaylist('mixed', 'House', 2), ...inPlaylist('mixed', 'Techno', 2), ...inPlaylist('mixed', 'Trance', 2), ...inPlaylist('hard', 'Hard dance', 4), ...inPlaylist('tiny', 'Metal', 1)];
  const own = new Set(['techno', 'mixed', 'hard', 'tiny']);
  const suggest = suggester(library, own, []);
  expect(suggest(song('x', 'Techno'))).toBe('techno');
  expect(suggest(song('x', 'EDM'))).toBe('hard'); // no playlist leans to EDM itself, and this one is all in its family
  expect(suggest(song('x', 'Metal'))).toBeNull();
  expect(suggest(song('x', null))).toBeNull();
  const chosen = suggester(library, own, [{ group: 'Techno', playlistId: 'mixed' }, { group: 'Metal', playlistId: 'deleted' }]);
  expect(chosen(song('x', 'Techno'))).toBe('mixed');
  expect(chosen(song('x', 'Metal'))).toBeNull();
  expect([isSure(song('x', 'House')), isSure(song('x', 'House', 'artist'))]).toEqual([true, false]);
});

test('the activity log keeps the last 200 changes', async () => {
  for (let i = 0; i < 203; i++) await logActivity('remove', { id: 'p', name: `P${i}` });
  const names = (await db.activity.orderBy('id').toArray()).map(a => a.playlistName);
  expect([names.length, names[0], names.at(-1)]).toEqual([200, 'P3', 'P202']);
  for (let i = 0; i < 203; i++) await logActivity('genre', { id: '', name: 'House' });
  expect(await db.activity.count()).toBe(400);
});

test('corrections move to another browser and back', async () => {
  const mine = [{ key: 'GBAAA1100001', genre: 'house' }, { key: 'GBAAA1100002', genre: 'k-pop' }];
  await db.overrides.clear();
  await db.overrides.bulkPut(mine);
  const file = await exportCorrections();
  expect(await importCorrections(file)).toMatchObject({ added: 0, replaced: 0, skipped: 0 });

  const here = [{ key: 'GBAAA1100001', genre: 'techno' }, { key: 'GBAAA1100009', genre: 'trance' }];
  await db.overrides.clear();
  await db.overrides.bulkPut(here);
  const extra = JSON.stringify({ ...JSON.parse(file), corrections: [...mine, { key: 'GBAAA1100003', genre: 'not a genre' }, null] });
  const imported = await importCorrections(extra);
  expect(imported).toMatchObject({ added: 1, replaced: 1, skipped: 2 });
  expect(await db.overrides.toArray()).toEqual([...mine, here[1]]);
  await undoImport(imported);
  expect(await db.overrides.toArray()).toEqual(here);

  for (const bad of ['', 'null', '[]', '{"corrections":[]}']) await expect(importCorrections(bad)).rejects.toThrow('not a file with Sortwave corrections');
});
