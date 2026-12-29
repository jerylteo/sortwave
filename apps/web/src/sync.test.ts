import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import type { Found } from '@sortwave/genre';
import { SpotifyError, type SpotifyClient } from '@sortwave/spotify';
import { db, getSetting, logOut, saveSettings, removeOldData } from './db.ts';
import { lookUpGenres, lookUpNewSongs } from './genres.ts';
import { buildSongs, filterSongs, NO_COUNTRY, NO_FILTERS } from './library.ts';
import { choosePlaylists, isOffered, listsOf, undoChoice } from './lists.ts';
import { syncLibrary } from './sync.ts';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 23);
const song = (id: string, day = 1) => ({
  added_at: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z`,
  item: { id, uri: `spotify:track:${id}`, type: 'track', name: `Song ${id}`, external_ids: { isrc: `gb-aaa-11-${id.padStart(5, '0')}` }, artists: [{ id: `artist${id}`, name: `Artist ${id}` }], album: { name: 'Album', release_date: '2020-01-01' } },
});
type Item = ReturnType<typeof song>;

/** A small Spotify with pages of two. */
class FakeSpotify {
  user = 'me';
  liked: Item[] = [song('3', 3), song('2', 2), song('1', 1)];
  playlists: { id: string; snapshot: string; items: Item[] | null; owner?: string }[] = [{ id: 'p', snapshot: 's1', items: [song('1'), song('9'), song('1')] }];
  calls: string[] = [];
  private page<T>(all: T[], path: string) {
    const at = Number(new URL(path, 'http://x').searchParams.get('at'));
    return { items: all.slice(at, at + 2), total: all.length, next: at + 2 < all.length ? `${path.split('?')[0]}?at=${at + 2}` : null };
  }
  async get(path: string): Promise<unknown> {
    this.calls.push(path);
    if (path === '/me') return { id: this.user };
    if (path.startsWith('/me/tracks')) return this.page(this.liked, path);
    if (path.startsWith('/me/playlists')) return this.page(this.playlists.map(p => ({ id: p.id, name: p.id, owner: { id: p.owner ?? 'me' }, collaborative: false, snapshot_id: p.snapshot, items: { total: p.items?.length ?? 0 } })), path);
    const items = this.playlists.find(p => path.startsWith(`/playlists/${p.id}/items`))!.items;
    if (!items) throw new SpotifyError('no', 403);
    return this.page(items, path);
  }
  async *pages(path: string) {
    let next: string | null = path;
    while (next) {
      const page = await this.get(next) as { next: string | null };
      yield page;
      next = page.next;
    }
  }
}
let fake: FakeSpotify;
const sync = (now = NOW) => { fake.calls = []; return syncLibrary(fake as unknown as SpotifyClient, () => {}, now); };
const likedIds = async () => (await db.liked.toArray()).map(l => l.trackId);
const trackIds = async () => (await db.tracks.toArray()).map(t => t.id);

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  fake = new FakeSpotify();
});

test('stores liked songs and playlists, with repeats and clean ISRCs', async () => {
  await sync();
  expect(await likedIds()).toEqual(['1', '2', '3']);
  expect((await db.playlistItems.toArray()).map(i => i.trackId)).toEqual(['1', '9', '1']);
  expect((await db.tracks.get('1'))!.isrc).toBe('GBAAA1100001');
});

test('reads only what is new', async () => {
  await sync();
  fake.liked.unshift(song('4', 4));
  await sync(NOW + 1000);
  expect(await likedIds()).toEqual(['1', '2', '3', '4']);
  expect(fake.calls).toEqual(['/me', '/me/tracks?limit=50', '/me/playlists?limit=50']);
});

test('notices unliked songs, and drops songs that are no longer used', async () => {
  await sync();
  fake.liked = [song('4', 4), song('3', 3), song('1', 1)];
  await sync(NOW + 1000);
  expect(await likedIds()).toEqual(['1', '3', '4']);
  expect(await trackIds()).toEqual(['1', '3', '4', '9']);
});

test('reads all liked songs again after a day', async () => {
  await sync();
  await sync(NOW + DAY);
  expect(fake.calls.filter(c => c.startsWith('/me/tracks'))).toHaveLength(2);
});

test('reads a changed playlist again, and removes a deleted one', async () => {
  await sync();
  fake.playlists = [{ id: 'p', snapshot: 's2', items: [song('7')] }, { id: 'q', snapshot: 'x', items: [song('8')] }];
  await sync();
  fake.playlists.pop();
  await sync();
  expect((await db.playlistItems.toArray()).map(i => i.trackId)).toEqual(['7']);
  expect(await trackIds()).toEqual(['1', '2', '3', '7']);
});

test('keeps stored playlists when Spotify returns none', async () => {
  await sync();
  fake.playlists = [];
  await sync();
  expect(await db.playlists.count()).toBe(1);
  expect(await getSetting('playlistsMissing')).toBe(true);
});

test('goes on when one playlist cannot be read', async () => {
  fake.playlists.unshift({ id: 'closed', snapshot: 's', items: null });
  await sync();
  expect((await db.playlists.get('closed'))!.unreadable).toBe(true);
  expect(await db.playlistItems.count()).toBe(3);
});

test('starts over for another Spotify account', async () => {
  await sync();
  Object.assign(fake, { user: 'other', liked: [], playlists: [] });
  await sync();
  expect([await db.tracks.count(), await db.playlists.count()]).toEqual([0, 0]);
});

test('logging out or a month away removes Spotify data but keeps corrections', async () => {
  for (const leave of [logOut, () => removeOldData(NOW + 31 * DAY)]) {
    await sync();
    await saveSettings({ clientId: 'id', refreshToken: 'r', lastOpenedAt: NOW });
    await db.overrides.put({ key: 'GBAAA1100001', genre: 'house' });
    await leave();
    expect([await db.tracks.count(), await db.playlists.count(), await db.overrides.count()]).toEqual([0, 0, 1]);
    expect([await getSetting('clientId'), await getSetting('userId')]).toEqual(['id', undefined]);
  }
  await logOut();
  expect(await getSetting('refreshToken')).toBeUndefined();
});

test('looks up new songs once, and all songs when the genre file changes', async () => {
  const asked: number[] = [];
  let version = 'v1';
  const found: Found = { byIsrc: new Map([['GBAAA1100001', { level: 'album', genres: ['house'] }]]), byArtistId: new Map(), byName: new Map(), countries: { byIsrc: new Map([['GBAAA1100001', ['KR']]]), byArtistId: new Map() } };
  const find = async (tracks: unknown[], old: string | null) => {
    asked.push(tracks.length);
    return old && old !== version ? { changed: version } : { found, version };
  };
  await sync();
  await lookUpGenres(find);
  await lookUpGenres(find);
  version = 'v2';
  fake.liked.unshift(song('4', 4));
  await sync(NOW + 1000);
  await lookUpGenres(find);
  expect(asked).toEqual([4, 0, 1, 5]);
  expect(await getSetting('genreFileVersion')).toBe('v2');
  version = 'v3';
  await lookUpGenres(find); // a new file alone is enough
  expect(asked).toEqual([4, 0, 1, 5, 0, 5]);
  expect(await getSetting('genreFileVersion')).toBe('v3');
  const songs = buildSongs(await db.tracks.toArray(), await db.liked.toArray(), await db.playlistItems.toArray(), await db.genres.toArray(), []);
  const from = (country: string) => filterSongs(songs, { ...NO_FILTERS, country }).map(s => s.track.id);
  expect([from('KR'), from('US'), from(NO_COUNTRY)]).toEqual([['1'], [], ['2', '3', '4', '9']]);
});

test('after a change, looks up genres only when songs are new, and never fails the change', async () => {
  let asked = 0;
  const find = async () => { asked++; return { found: { byIsrc: new Map(), byArtistId: new Map(), byName: new Map(), countries: { byIsrc: new Map(), byArtistId: new Map() } }, version: 'v1' }; };
  await sync();
  await lookUpNewSongs(async () => { throw new TypeError('offline'); });
  expect(await db.genres.count()).toBe(0);
  await lookUpNewSongs(find);
  await lookUpNewSongs(find);
  expect([asked, await db.genres.count()]).toEqual([1, 4]);
});

test('own corrections win, and filters combine', async () => {
  await sync();
  await db.genres.bulkPut([{ trackId: '1', level: 'album', genres: ['house'] }, { trackId: '2', level: 'track', genres: ['electronic'] }, { trackId: '3', level: null, genres: [] }]);
  await db.overrides.put({ key: 'GBAAA1100003', genre: 'liquid funk' });
  const songs = buildSongs(await db.tracks.toArray(), await db.liked.toArray(), await db.playlistItems.toArray(), await db.genres.toArray(), await db.overrides.toArray());
  expect(songs.map(s => [s.track.id, s.group, s.source])).toEqual([['1', 'House', 'album'], ['2', null, 'track'], ['3', 'Drum and bass', 'you'], ['9', null, 'waiting']]);
  const ids = (f: object) => filterSongs(songs, { ...NO_FILTERS, ...f }).map(s => s.track.id);
  expect(ids({ place: 'p' })).toEqual(['1', '9']);
  expect(ids({ place: 'liked', source: 'guess' })).toEqual(['1']);
  expect(ids({ text: 'artist 3' })).toEqual(['3']);
  expect(ids({ genre: { kind: 'group', id: 'Not sorted' }, place: 'liked' })).toEqual(['2']);
});

const countedIds = async () => {
  const lists = listsOf(await db.playlists.toArray(), await getSetting('userId'));
  return buildSongs(await db.tracks.toArray(), await db.liked.toArray(), await db.playlistItems.toArray(), await db.genres.toArray(), [], lists).map(s => s.track.id);
};
const itemCalls = () => fake.calls.filter(c => c.startsWith('/playlists/'));

test('leaves followed playlists unread until they are chosen, and keeps the choice', async () => {
  fake.playlists.push({ id: 'theirs', snapshot: 's', items: [song('8')], owner: 'someone' });
  await sync();
  expect(itemCalls().some(c => c.includes('theirs'))).toBe(false);
  expect(await countedIds()).toEqual(['1', '2', '3', '9']);

  const chosen = await choosePlaylists(new Map([['p', true], ['theirs', true]]), 'me');
  expect([chosen.added.map(p => p.id), chosen.leftOut]).toEqual([['theirs'], []]);
  await sync(NOW + 1000);
  expect(await countedIds()).toEqual(['1', '2', '3', '8', '9']);
  await sync(NOW + 2000);
  expect(itemCalls()).toEqual([]);
  expect(await countedIds()).toHaveLength(5);
});

test('takes an own playlist out of Sortwave without a request, and undo brings it back', async () => {
  await sync();
  fake.calls = [];
  const chosen = await choosePlaylists(new Map([['p', false]]), 'me');
  expect(fake.calls).toEqual([]);
  expect(await countedIds()).toEqual(['1', '2', '3']);
  // Its songs are still read, so that New likes knows what is filed.
  fake.playlists[0] = { id: 'p', snapshot: 's2', items: [song('1'), song('9'), song('7')] };
  await sync(NOW + 1000);
  expect(await db.playlistItems.count()).toBe(3);
  expect(await countedIds()).toEqual(['1', '2', '3']);
  await undoChoice(chosen);
  expect(await countedIds()).toEqual(['1', '2', '3', '7', '9']);
  expect((await db.activity.toArray()).map(a => a.kind)).toEqual(['hide', 'show']);
});

test('reads a followed playlist that is looked at, without counting it', async () => {
  fake.playlists.push({ id: 'theirs', snapshot: 's', items: [song('8')], owner: 'someone' }, { id: 'other', snapshot: 's', items: [song('7')], owner: 'someone' });
  await syncLibrary(fake as unknown as SpotifyClient, () => {}, NOW, new Set(['theirs']));
  expect(itemCalls().some(c => c.includes('other'))).toBe(false);
  expect(await countedIds()).toEqual(['1', '2', '3', '9']);
  const playlists = await db.playlists.toArray();
  const songs = buildSongs(await db.tracks.toArray(), await db.liked.toArray(), await db.playlistItems.toArray(), [], [], listsOf(playlists, 'me', new Set(['theirs'])));
  expect(filterSongs(songs, { ...NO_FILTERS, place: 'followed' }).map(s => s.track.id)).toEqual(['8']);
  expect(playlists.map(p => isOffered(p, 'me'))).toEqual([true, true, true]);
  // Taking it out of Sortwave also takes it out of the filter.
  await db.playlists.update('theirs', { counted: false });
  expect(isOffered((await db.playlists.get('theirs'))!, 'me')).toBe(false);
});
