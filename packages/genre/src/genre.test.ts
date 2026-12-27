import { gzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { allGenres, families, findGenres, genreLabel, groupOf, mainGenre, resolveHit, wantedFor, genresAbove, hasSubgenres, isWithin, matchGenre, resolveCountries, suggestGenres } from './index.ts';

const ARTIST = '0123456789012345678901';
const FILE = [
  JSON.stringify({ licence: 'test', genres: ['electronic', 'liquid funk', 'synthwave'] }),
  'IGBAAA1100001t0001',
  `A${ARTIST}i02`,
  'N鄧紫棋\tr02',
  `P${ARTIST}KR`,
  'CGBAAA1100002KRUS',
  'CGBAAA1100003JP',
].join('\n');
const track = (isrc: string | null, id: string | null, name: string) => ({ isrc, artists: [{ id, name }] });
const tracks = [
  track('GBAAA1100001', ARTIST, 'Someone'),
  track('GBAAA1100002', ARTIST, 'Someone'),
  track(null, null, '鄧紫棋!'),
  track('GBAAA1100003', null, 'Nobody'),
];

test.each([['gzipped', gzipSync(FILE)], ['already unpacked', Buffer.from(FILE)]])('finds genres in a %s file', async (_, bytes) => {
  const found = await findGenres(new Blob([new Uint8Array(bytes)]), wantedFor(tracks));
  expect(tracks.map(t => resolveHit(t, found))).toEqual([
    { level: 'track', genres: ['electronic', 'liquid funk'] },
    { level: 'inferred', genres: ['synthwave'] },
    { level: 'name', genres: ['synthwave'] },
    null,
  ]);
  expect(tracks.map(t => resolveCountries(t, found))).toEqual([['KR'], ['KR', 'US'], [], ['JP']]);
});

test('sorts by a specific genre before a vague one', () => {
  expect(mainGenre(['electronic', 'liquid funk'])).toBe('liquid funk');
  expect(mainGenre(['electronic'])).toBe('electronic');
  expect(mainGenre([])).toBeNull();
});

test('puts subgenres in the group a listener expects', () => {
  const expected = {
    'liquid funk': 'Drum and bass', 'deep house': 'House', 'melodic dubstep': 'Dubstep', 'kawaii future bass': 'Future bass', darksynth: 'Synthwave',
    'lo-fi hip hop': 'Lo-fi', 'death metal': 'Metal', 'neo soul': 'Soul and funk', bebop: 'Jazz', electropop: 'Synth-pop',
  };
  expect(Object.fromEntries(Object.keys(expected).map(g => [g, groupOf(g)]))).toEqual(expected);
  expect(groupOf('electronic')).toBeNull();
});

test('knows what each subgenre sits under', () => {
  expect(genresAbove('full-on')).toEqual(['psytrance']);
  expect(genresAbove('psytrance')).toEqual([]);
  expect(isWithin('melodic death metal', 'metal')).toBe(true);
  expect(isWithin('metal', 'melodic death metal')).toBe(false);
  expect([hasSubgenres('psytrance'), hasSubgenres('night full-on')]).toEqual([true, false]);
  for (const genre of allGenres) for (const above of genresAbove(genre)) expect(groupOf(above)).toBe(groupOf(genre));
});

test('every group belongs to one family', () => {
  const groups = families.flatMap(f => f.groups);
  expect(new Set(groups).size).toBe(groups.length);
  expect(new Set(allGenres.map(groupOf)).difference(new Set([...groups, 'Other'])).size).toBe(0);
});

test('writes genre names for people', () => {
  expect(['uk garage', 'edm', 'contemporary r&b', 'k-pop', 'deep house'].map(genreLabel)).toEqual(['UK garage', 'EDM', 'Contemporary R&B', 'K-pop', 'Deep house']);
});

test('finds a genre however it is written, and suggests close ones', () => {
  expect(['Synth wave', 'synth-wave', 'Drum & Bass', 'drum n bass', 'dnb', 'RnB', 'HipHop', 'k pop'].map(matchGenre))
    .toEqual(['synthwave', 'synthwave', 'drum and bass', 'drum and bass', 'drum and bass', 'r&b', 'hip hop', 'k-pop']);
  expect(matchGenre('sinthwave')).toBeNull();
  expect(suggestGenres('sinthwave')[0]).toBe('synthwave');
  expect(suggestGenres('tecno')[0]).toBe('techno');
  expect(suggestGenres('qqqqqq')).toEqual([]);
});
