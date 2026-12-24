import { expect, test } from 'vitest';
import { filterSongs, isFaded, mixOf, NO_FILTERS, type Filters, type Song } from './library.ts';
import { headline } from './MixPage.tsx';

const song = (group: string | null, genre: string | null, more: { source?: Song['source']; year?: number | null } = {}): Song => ({
  track: { id: genre ?? 'none', uri: '', name: 'Song', isrc: null, artists: [], album: '', releaseYear: more.year === undefined ? 2020 : more.year },
  liked: false, likedAt: null, playlistIds: [], genre, group, source: more.source ?? 'track',
});
const songs = [
  song('House', 'deep house'), song('House', 'house', { year: 1995, source: 'album' }), song('Techno', 'techno', { year: null }),
  song('Dubstep', 'dubstep'), song(null, 'electronic'), song(null, null, { source: 'none' }),
];
const genres = (f: Partial<Filters>, ...skip: (keyof Filters)[]) => filterSongs(songs, { ...NO_FILTERS, ...f }, ...skip).map(s => s.genre);

test('filters by family, group and exact genre', () => {
  expect(genres({ genre: { kind: 'family', id: 'House' } })).toEqual(['deep house', 'house', 'techno']);
  expect(genres({ genre: { kind: 'group', id: 'House' } })).toEqual(['deep house', 'house']);
  expect(genres({ genre: { kind: 'genre', id: 'house' } })).toEqual(['house']);
});

test('filters by release year, and a chart can leave its own filter out', () => {
  expect(genres({ years: [0, 1999] })).toEqual(['house']);
  expect(genres({ years: [0, 1999], source: 'track' }, 'source')).toEqual(['house']);
  expect(genres({ years: [0, 1999], source: 'track' }, 'years')).toEqual(['deep house', 'techno', 'dubstep', 'electronic']);
});

test('measures how mixed a playlist is without the unknown songs', () => {
  expect(mixOf(songs)).toEqual({ songs: 6, known: 4, top: 'House', share: 0.75 });
  expect(mixOf(songs.slice(4))).toBeNull();
});

test('fades every mark outside the picked genre', () => {
  const faded = (kind: 'family' | 'group' | 'genre', id: string) => [
    { family: 'House' }, { family: 'House', group: 'House' }, { family: 'House', group: 'House', genre: 'deep house' }, { family: 'Bass' }, { family: null },
  ].map(mark => isFaded({ kind, id }, mark));
  expect(faded('family', 'House')).toEqual([false, false, false, true, true]);
  expect(faded('group', 'Techno')).toEqual([false, true, true, true, true]);
  expect(faded('genre', 'house')).toEqual([false, false, true, true, true]);
});

test('names the biggest genre', () => {
  expect(headline(songs, NO_FILTERS)).toBe('House is the biggest genre in your library');
  expect(headline(songs.slice(1, 3), { ...NO_FILTERS, place: 'p' }, 'Gym')).toBe('House and Techno tie for biggest genre in Gym');
  expect(headline([], NO_FILTERS)).toBe('No genres in this selection');
});
