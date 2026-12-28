import { families, familyOf, groupOf, isWithin, mainGenre, type Level } from '@sortwave/genre';
import type { SpotifyTrack } from '@sortwave/spotify';
import type { GenreRow, Liked, Override, PlaylistItem } from './db.ts';
import { overrideKey } from './db.ts';
import type { Lists } from './lists.ts';

export type Source = Level | 'you' | 'none' | 'waiting';

export interface Song {
  track: SpotifyTrack;
  liked: boolean;
  likedAt: string | null;
  /** Only playlists that count in Sortwave. */
  playlistIds: string[];
  /** The user's own playlists among them. */
  ownIds: string[];
  /** Playlists with this song that do not count. */
  leftOutIds: string[];
  /** When the song was last added to each playlist. */
  addedTo: Map<string, string>;
  genre: string | null;
  /** Null when there is no genre, or it is too broad to sort by. */
  group: string | null;
  source: Source;
  /** Where its artists are from, as 2-letter codes. Empty when that is not known. */
  countries: string[];
}

export const SOURCE_LABELS: Record<Source, string> = {
  track: 'From the song itself',
  album: 'Guessed from the album',
  artist: 'Guessed from the artist',
  inferred: "Guessed from the artist's other songs",
  name: "Guessed from the artist's name",
  you: 'Set by you',
  none: 'No genre found',
  waiting: 'Not looked up yet',
};
const GUESSES: Source[] = ['album', 'artist', 'inferred', 'name'];
export const isGuess = (source: Source) => GUESSES.includes(source);

const NO_LISTS: Lists = { own: new Set(), leftOut: new Set() };

/** Leaves out stored songs that are in no list that counts. */
export function buildSongs(tracks: SpotifyTrack[], liked: Liked[], items: PlaylistItem[], genres: GenreRow[], overrides: Override[], { own, leftOut }: Lists = NO_LISTS): Song[] {
  const likedAt = new Map(liked.map(l => [l.trackId, l.addedAt]));
  const rows = new Map(genres.map(g => [g.trackId, g]));
  const yours = new Map(overrides.map(o => [o.key, o.genre]));
  const playlists = new Map<string, Map<string, string>>();
  const elsewhere = new Map<string, Set<string>>();
  for (const item of items) {
    if (leftOut.has(item.playlistId)) {
      elsewhere.set(item.trackId, (elsewhere.get(item.trackId) ?? new Set()).add(item.playlistId));
      continue;
    }
    const added = playlists.get(item.trackId) ?? new Map<string, string>();
    if (item.addedAt >= (added.get(item.playlistId) ?? '')) added.set(item.playlistId, item.addedAt);
    playlists.set(item.trackId, added);
  }
  return tracks.filter(t => likedAt.has(t.id) || playlists.has(t.id)).map(track => {
    const row = rows.get(track.id);
    const addedTo = playlists.get(track.id) ?? new Map<string, string>();
    const yourGenre = yours.get(overrideKey(track));
    const genre = yourGenre ?? mainGenre(row?.genres ?? []);
    return {
      track, genre, liked: likedAt.has(track.id), likedAt: likedAt.get(track.id) ?? null, addedTo,
      playlistIds: [...addedTo.keys()], ownIds: [...addedTo.keys()].filter(id => own.has(id)), leftOutIds: [...elsewhere.get(track.id) ?? []],
      group: genre && groupOf(genre), source: yourGenre ? 'you' : row ? row.level ?? 'none' : 'waiting', countries: row?.countries ?? [],
    };
  });
}

export const NO_GROUP = 'Not sorted';
/** A genre includes its subgenres. Exact leaves them out. */
export interface GenrePick { kind: 'family' | 'group' | 'genre' | 'exact'; id: string }
export interface Filters {
  /** "liked", OWN, FOLLOWED, a playlist ID, or empty for the whole library. */
  place: string;
  source: string;
  genre: GenrePick | null;
  /** First and last release year. */
  years: [number, number] | null;
  text: string;
  /** A 2-letter code, or NO_COUNTRY. */
  country: string;
  /** When the song was added to the place: a number of days such as "30d", or a year. */
  added: string;
}
/** All of the user's own playlists, or all the ones they follow. */
export const OWN = 'own';
export const FOLLOWED = 'followed';
export const NO_COUNTRY = 'unknown';
export const NO_FILTERS: Filters = { place: '', source: '', country: '', genre: null, years: null, text: '', added: '' };

const groupName = (song: Song) => song.group ?? NO_GROUP;
/** Stands for songs without a family in the charts. */
export const REST = 'Everything else';
/** Null for songs without a group, and for genres outside every family. */
export const familyName = (song: Song) => (song.group && familyOf(song.group)?.name) || null;

function matchesGenre(song: Song, pick: GenrePick): boolean {
  if (pick.kind === 'family') return familyName(song) === pick.id;
  if (pick.kind === 'group') return groupName(song) === pick.id;
  return pick.kind === 'exact' ? song.genre === pick.id : !!song.genre && isWithin(song.genre, pick.id);
}

/** Drops the filter on playlists that were removed. */
export function withoutGonePlace(f: Filters, playlists: { id: string; ownerId: string }[], userId: string | undefined): Filters {
  const there = !f.place || f.place === 'liked'
    || playlists.some(p => f.place === OWN ? p.ownerId === userId : f.place === FOLLOWED ? p.ownerId !== userId : p.id === f.place);
  return there ? f : { ...f, place: '' };
}

/** The playlists of a place that hold the song. */
function idsIn(song: Song, place: string): string[] {
  if (place === OWN) return song.ownIds;
  if (place === FOLLOWED) return song.playlistIds.filter(id => !song.ownIds.includes(id));
  return song.playlistIds.filter(id => id === place);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Whether a song was added to a place in a period of the added filter. */
export function wasAdded(song: Song, period: string, place = '', now = Date.now()): boolean {
  const at = addedAt(song, place);
  return period.endsWith('d') ? Date.parse(at) >= now - parseInt(period) * DAY_MS : at.startsWith(period);
}

/** The years in which songs were added to a place, newest first. Very old playlists have 1970, which means unknown. */
export const yearsAdded = (songs: Song[], place: string) => countBy(songs, s => {
  const year = addedAt(s, place).slice(0, 4);
  return year > '2000' ? year : null;
}).sort((a, b) => b.id.localeCompare(a.id));

/** Pass skip to leave one filter out, so that a chart does not filter itself. */
export function filterSongs(songs: Song[], f: Filters, ...skip: (keyof Filters)[]): Song[] {
  const text = f.text.trim().toLowerCase();
  const off = (key: keyof Filters) => skip.includes(key) || !f[key];
  return songs.filter(s =>
    (off('place') || (f.place === 'liked' ? s.liked : idsIn(s, f.place).length > 0))
    && (off('added') || wasAdded(s, f.added, skip.includes('place') ? '' : f.place))
    && (off('source') || (f.source === 'guess' ? isGuess(s.source) : s.source === f.source))
    && (off('country') || (f.country === NO_COUNTRY ? !s.countries.length : s.countries.includes(f.country)))
    && (off('genre') || matchesGenre(s, f.genre!))
    && (off('years') || (s.track.releaseYear !== null && s.track.releaseYear >= f.years![0] && s.track.releaseYear <= f.years![1]))
    && (off('text') || [s.track.name, s.genre ?? '', ...s.track.artists.map(a => a.name)].some(v => v.toLowerCase().includes(text))));
}

/** When a song was last added to a place, or anywhere for an empty place. Empty when Spotify does not say. */
export function addedAt(song: Song, place = ''): string {
  if (place === 'liked') return song.likedAt ?? '';
  const dates = place ? idsIn(song, place).map(id => song.addedTo.get(id) ?? '') : [song.likedAt ?? '', ...song.addedTo.values()];
  return dates.reduce((a, b) => a > b ? a : b, '');
}

/** Last added first. */
export const newestFirst = (songs: Song[], place = '') => songs.toSorted((a, b) => addedAt(b, place).localeCompare(addedAt(a, place)));

/** How many songs have an artist from each country, biggest first, and how many have none known. */
export function countCountries(songs: Song[]): { known: { id: string; count: number }[]; unknown: number } {
  const counts = new Map<string, number>();
  for (const id of songs.flatMap(s => s.countries)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return { known: [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count), unknown: songs.filter(s => !s.countries.length).length };
}

/** Biggest first. Songs for which key gives null are left out. */
export function countBy(songs: Song[], key: (song: Song) => string | null): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const song of songs) {
    const id = key(song);
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

export interface Mix { songs: number; known: number; top: string; share: number }

/** How mixed a playlist is: the biggest family's share of the songs that have a genre. Null when none has one. */
export function mixOf(songs: Song[]): Mix | null {
  const known = songs.filter(s => s.group).length;
  const [top] = countBy(songs, familyName);
  return top ? { songs: songs.length, known, top: top.id, share: top.count / known } : null;
}

export const groupColor = (group: string | null) => (group && familyOf(group)?.color) || 'var(--none)';
export const familyColor = (family: string | null) => families.find(f => f.name === family)?.color ?? 'var(--none)';
export function pickFamily(pick: GenrePick): string | null {
  if (pick.kind === 'family') return pick.id;
  const group = pick.kind === 'group' ? pick.id : groupOf(pick.id);
  return (group && familyOf(group)?.name) || null;
}
/** The text colour that reads best on a family colour. */
export const inkOn = (family: string | null) => family && ['Pop', 'Hip hop', 'EDM'].includes(family) ? '#ffffff' : '#12062b';

/** Whether a mark fades because another genre is picked. */
export function isFaded(pick: GenrePick | null, mark: { family: string | null; group?: string; genre?: string }): boolean {
  if (!pick) return false;
  if (pick.kind === 'family') return mark.family !== pick.id;
  const group = pick.kind === 'group' ? pick.id : groupOf(pick.id) ?? NO_GROUP;
  if (!mark.group) return (familyOf(group)?.name ?? null) !== mark.family;
  if (mark.group !== group) return true;
  if (pick.kind === 'group' || !mark.genre) return false;
  return pick.kind === 'exact' ? mark.genre !== pick.id : !isWithin(mark.genre, pick.id);
}
