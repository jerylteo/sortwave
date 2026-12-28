import { expect, test } from 'vitest';
import { allGenres, groupOf } from '@sortwave/genre';
import { addedAt, filterSongs, isFaded, mixOf, newestFirst, NO_FILTERS, wasAdded, withoutGonePlace, yearsAdded, type Filters, type GenrePick, type Song } from './library.ts';
import { branchesOf, exactly, levelOf, pathTo, pickLabel } from './genreTree.ts';
import { headline } from './MixPage.tsx';

const song = (group: string | null, genre: string | null, more: { source?: Song['source']; year?: number | null } = {}): Song => ({
  track: { id: genre ?? 'none', uri: '', name: 'Song', isrc: null, artists: [], album: '', releaseYear: more.year === undefined ? 2020 : more.year },
  liked: false, likedAt: null, countries: [], playlistIds: [], ownIds: [], leftOutIds: [], addedTo: new Map(), genre, group, source: more.source ?? 'track',
});
const songs = [
  song('House', 'deep house'), song('House', 'house', { year: 1995, source: 'album' }), song('Disco', 'nu disco', { year: null }),
  song('Dubstep', 'dubstep'), song(null, 'electronic'), song(null, null, { source: 'none' }),
];
const genres = (f: Partial<Filters>, ...skip: (keyof Filters)[]) => filterSongs(songs, { ...NO_FILTERS, ...f }, ...skip).map(s => s.genre);

test('filters by family, group and exact genre', () => {
  expect(genres({ genre: { kind: 'family', id: 'House' } })).toEqual(['deep house', 'house', 'nu disco']);
  expect(genres({ genre: { kind: 'group', id: 'House' } })).toEqual(['deep house', 'house']);
  expect(genres({ genre: { kind: 'genre', id: 'house' } })).toEqual(['deep house', 'house']);
  expect(genres({ genre: { kind: 'exact', id: 'house' } })).toEqual(['house']);
});

test('filters by release year, and a chart can leave its own filter out', () => {
  expect(genres({ years: [0, 1999] })).toEqual(['house']);
  expect(genres({ years: [0, 1999], source: 'track' }, 'source')).toEqual(['house']);
  expect(genres({ years: [0, 1999], source: 'track' }, 'years')).toEqual(['deep house', 'nu disco', 'dubstep', 'electronic']);
});

test('measures how mixed a playlist is without the unknown songs', () => {
  expect(mixOf(songs)).toEqual({ songs: 6, known: 4, top: 'House', share: 0.75 });
  expect(mixOf(songs.slice(4))).toBeNull();
});

test('fades every mark outside the picked genre', () => {
  const faded = (kind: GenrePick['kind'], id: string) => [
    { family: 'House' }, { family: 'House', group: 'House' }, { family: 'House', group: 'House', genre: 'deep house' }, { family: 'Bass' }, { family: null },
  ].map(mark => isFaded({ kind, id }, mark));
  expect(faded('family', 'House')).toEqual([false, false, false, true, true]);
  expect(faded('group', 'Disco')).toEqual([false, true, true, true, true]);
  expect(faded('exact', 'house')).toEqual([false, false, true, true, true]);
  expect(faded('genre', 'house')).toEqual([false, false, false, true, true]);
});

test('names the biggest genre', () => {
  expect(headline(songs, NO_FILTERS)).toBe('House is the biggest genre in your library');
  expect(headline(songs.slice(1, 3), { ...NO_FILTERS, place: 'p' }, 'Gym')).toBe('House is the biggest genre in Gym');
  expect(headline([], NO_FILTERS)).toBe('No genres in this selection');
});

const trance = [song('Trance', 'trance'), song('Trance', 'progressive trance'), song('Psytrance', 'psytrance'), song('Psytrance', 'full-on'), song('Psytrance', 'night full-on')];
const labels = (list: Song[], pick: GenrePick | null) => levelOf(list, pick).branches.map(b => `${pickLabel(b.pick)} ${b.songs.length}`);

test('goes from a family down to its subgenres', () => {
  const all = [...trance, song('Techno', 'techno'), song('Other', 'aboio')];
  expect(labels(all, null)).toEqual(['Trance 5', 'Techno 1', 'Other 1']);
  expect(labels(all, { kind: 'family', id: 'Trance' })).toEqual(['Psytrance 3', 'Just Trance 1', 'Progressive trance 1']);
  expect(labels(all, { kind: 'group', id: 'Psytrance' })).toEqual(['Full-on 2', 'Just Psytrance 1']);
  expect(labels(all, { kind: 'genre', id: 'full-on' })).toEqual(['Just Full-on 1', 'Night full-on 1']);
  // Nothing below it, so the list keeps showing its neighbours.
  expect(labels(all, { kind: 'genre', id: 'night full-on' })).toEqual(['Just Full-on 1', 'Night full-on 1']);
  expect(labels(all, exactly('psytrance'))).toEqual(['Full-on 2', 'Just Psytrance 1']);
  expect(labels(all, { kind: 'family', id: 'Techno' })).toEqual(['Trance 5', 'Techno 1', 'Other 1']);
  expect(pathTo({ kind: 'genre', id: 'night full-on' }).map(pickLabel)).toEqual(['Trance', 'Psytrance', 'Full-on', 'Night full-on']);
});

test('skips a genre whose songs are all in one subgenre', () => {
  const list = [...['electropop', 'electropop', 'pop', 'k-pop'].map(g => song(groupOf(g), g))];
  expect(labels(list, { kind: 'family', id: 'Pop' })).toEqual(['Electropop 2', 'Just Pop 1', 'K-pop 1']);
  // All trance here is psytrance, so opening Trance goes straight to what tells the songs apart.
  expect(labels(trance.slice(2), { kind: 'family', id: 'Trance' })).toEqual(['Full-on 2', 'Just Psytrance 1']);
  expect(levelOf(trance.slice(2), { kind: 'genre', id: 'full-on' }).path.map(pickLabel)).toEqual(['Trance', 'Psytrance', 'Full-on']);
});

test('no song gets lost on the way down', () => {
  const every = allGenres.filter(groupOf).map(g => song(groupOf(g), g));
  const check = (list: Song[], pick: GenrePick) => {
    const branches = branchesOf(list, pick);
    if (!branches.length) return;
    expect(branches.flatMap(b => b.songs)).toHaveLength(list.length);
    for (const b of branches) {
      expect(new Set(filterSongs(every, { ...NO_FILTERS, genre: b.pick }))).toEqual(new Set(b.songs));
      if (b.pick.kind !== 'exact') check(b.songs, b.pick);
    }
  };
  for (const { pick, songs: inside } of levelOf(every, null).branches) check(inside, pick);
});

test('drops the filter on a removed playlist and keeps the others', () => {
  const filters: Filters = { ...NO_FILTERS, place: 'p', text: 'x' };
  expect(withoutGonePlace(filters, [{ id: 'p', ownerId: 'me' }], 'me')).toBe(filters);
  expect(withoutGonePlace(filters, [], 'me')).toEqual({ ...filters, place: '' });
  const liked: Filters = { ...filters, place: 'liked' };
  expect(withoutGonePlace(liked, [], 'me')).toBe(liked);
});

test('sorts by the date added to a place', () => {
  const at = (genre: string, likedAt: string | null, added: [string, string][]): Song => ({ ...song('House', genre), likedAt, playlistIds: added.map(([id]) => id), addedTo: new Map(added) });
  const list = [at('a', '2026-01-01', [['p', '2026-03-01']]), at('b', '2026-02-01', []), at('c', null, [['p', '2026-04-01']])];
  const order = (place?: string) => newestFirst(list, place).map(s => s.genre);
  expect(order()).toEqual(['c', 'a', 'b']);
  expect(order('liked')).toEqual(['b', 'a', 'c']);
  expect(order('p')).toEqual(['c', 'a', 'b']);
  expect(addedAt(list[1]!, 'p')).toBe('');
});

test('filters by own and followed playlists, and by when a song was added there', () => {
  const at = (genre: string, own: [string, string][], followed: [string, string][]): Song =>
    ({ ...song('House', genre), playlistIds: [...own, ...followed].map(([id]) => id), ownIds: own.map(([id]) => id), addedTo: new Map([...own, ...followed]) });
  const list = [at('a', [['p', '2024-05-01']], [['q', '2026-05-01']]), at('b', [['p', '2026-02-01']], []), at('c', [], [['q', '1970-01-01']])];
  const ids = (f: Partial<Filters>) => filterSongs(list, { ...NO_FILTERS, ...f }).map(s => s.genre);
  expect(ids({ place: 'own' })).toEqual(['a', 'b']);
  expect(ids({ place: 'followed' })).toEqual(['a', 'c']);
  expect(ids({ added: '2026' })).toEqual(['a', 'b']);
  expect(ids({ added: '2026', place: 'own' })).toEqual(['b']);
  expect(ids({ added: '2024', place: 'p' })).toEqual(['a']);
  expect(yearsAdded(list, '').map(y => y.id)).toEqual(['2026']);
  expect(yearsAdded(list, 'own').map(y => y.id)).toEqual(['2026', '2024']);
  const now = Date.parse('2026-02-20');
  expect(list.map(s => wasAdded(s, '30d', 'own', now))).toEqual([false, true, false]);
  const followed: Filters = { ...NO_FILTERS, place: 'followed' };
  expect(withoutGonePlace(followed, [{ id: 'q', ownerId: 'other' }], 'me')).toBe(followed);
  expect(withoutGonePlace(followed, [{ id: 'p', ownerId: 'me' }], 'me').place).toBe('');
});
