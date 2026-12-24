import { families, familyOf, groupOf, mainGenre, type Level } from '@sortwave/genre';
import type { SpotifyTrack } from '@sortwave/spotify';
import type { GenreRow, Liked, Override, PlaylistItem } from './db.ts';
import { overrideKey } from './db.ts';

export type Source = Level | 'you' | 'none' | 'waiting';

export interface Song {
  track: SpotifyTrack;
  liked: boolean;
  likedAt: string | null;
  playlistIds: string[];
  genre: string | null;
  /** Null when there is no genre, or it is too broad to sort by. */
  group: string | null;
  source: Source;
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

export function buildSongs(tracks: SpotifyTrack[], liked: Liked[], items: PlaylistItem[], genres: GenreRow[], overrides: Override[]): Song[] {
  const likedAt = new Map(liked.map(l => [l.trackId, l.addedAt]));
  const rows = new Map(genres.map(g => [g.trackId, g]));
  const yours = new Map(overrides.map(o => [o.key, o.genre]));
  const playlists = new Map<string, Set<string>>();
  for (const item of items) {
    const ids = playlists.get(item.trackId) ?? new Set();
    playlists.set(item.trackId, ids.add(item.playlistId));
  }
  return tracks.map(track => {
    const row = rows.get(track.id);
    const own = yours.get(overrideKey(track));
    const genre = own ?? mainGenre(row?.genres ?? []);
    return {
      track, genre, liked: likedAt.has(track.id), likedAt: likedAt.get(track.id) ?? null, playlistIds: [...playlists.get(track.id) ?? []],
      group: genre && groupOf(genre), source: own ? 'you' : row ? row.level ?? 'none' : 'waiting',
    };
  });
}

export const NO_GROUP = 'Not sorted';
export interface GenrePick { kind: 'family' | 'group' | 'genre'; id: string }
export interface Filters {
  place: string;
  source: string;
  genre: GenrePick | null;
  /** First and last release year. */
  years: [number, number] | null;
  text: string;
}
export const NO_FILTERS: Filters = { place: '', source: '', genre: null, years: null, text: '' };

const groupName = (song: Song) => song.group ?? NO_GROUP;
/** Stands for songs without a family in the charts. */
export const REST = 'Everything else';
/** Null for songs without a group, and for genres outside every family. */
export const familyName = (song: Song) => (song.group && familyOf(song.group)?.name) || null;

function matchesGenre(song: Song, pick: GenrePick): boolean {
  if (pick.kind === 'family') return familyName(song) === pick.id;
  return pick.kind === 'group' ? groupName(song) === pick.id : song.genre === pick.id;
}

/** Pass skip to leave one filter out, so that a chart does not filter itself. */
export function filterSongs(songs: Song[], f: Filters, ...skip: (keyof Filters)[]): Song[] {
  const text = f.text.trim().toLowerCase();
  const off = (key: keyof Filters) => skip.includes(key) || !f[key];
  return songs.filter(s =>
    (off('place') || (f.place === 'liked' ? s.liked : s.playlistIds.includes(f.place)))
    && (off('source') || (f.source === 'guess' ? isGuess(s.source) : s.source === f.source))
    && (off('genre') || matchesGenre(s, f.genre!))
    && (off('years') || (s.track.releaseYear !== null && s.track.releaseYear >= f.years![0] && s.track.releaseYear <= f.years![1]))
    && (off('text') || [s.track.name, s.genre ?? '', ...s.track.artists.map(a => a.name)].some(v => v.toLowerCase().includes(text))));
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
export const inkOn = (family: string | null) => family === 'Pop' || family === 'Hip hop' ? '#ffffff' : '#12062b';

/** Whether a mark fades because another genre is picked. */
export function isFaded(pick: GenrePick | null, mark: { family: string | null; group?: string; genre?: string }): boolean {
  if (!pick) return false;
  if (pick.kind === 'family') return mark.family !== pick.id;
  const group = pick.kind === 'group' ? pick.id : groupOf(pick.id) ?? NO_GROUP;
  if (!mark.group) return (familyOf(group)?.name ?? null) !== mark.family;
  return mark.group !== group || (pick.kind === 'genre' && !!mark.genre && mark.genre !== pick.id);
}
