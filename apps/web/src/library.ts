import { familyOf, groupOf, mainGenre, type Level } from '@sortwave/genre';
import type { SpotifyTrack } from '@sortwave/spotify';
import type { GenreRow, Liked, Override, PlaylistItem } from './db.ts';
import { overrideKey } from './db.ts';

export type Source = Level | 'you' | 'none' | 'waiting';

export interface Song {
  track: SpotifyTrack;
  liked: boolean;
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
  const likedIds = new Set(liked.map(l => l.trackId));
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
      track, genre, liked: likedIds.has(track.id), playlistIds: [...playlists.get(track.id) ?? []],
      group: genre && groupOf(genre), source: own ? 'you' : row ? row.level ?? 'none' : 'waiting',
    };
  });
}

export const NO_GROUP = 'Not sorted';
export interface Filters { place: string; source: string; group: string; text: string }
export const NO_FILTERS: Filters = { place: '', source: '', group: '', text: '' };

/** Pass skip to leave one filter out, so that a chart does not filter itself. */
export function filterSongs(songs: Song[], f: Filters, skip?: keyof Filters): Song[] {
  const text = f.text.trim().toLowerCase();
  return songs.filter(s =>
    (skip === 'place' || !f.place || (f.place === 'liked' ? s.liked : s.playlistIds.includes(f.place)))
    && (skip === 'source' || !f.source || (f.source === 'guess' ? isGuess(s.source) : s.source === f.source))
    && (skip === 'group' || !f.group || (s.group ?? NO_GROUP) === f.group)
    && (skip === 'text' || !text || [s.track.name, s.genre ?? '', ...s.track.artists.map(a => a.name)].some(v => v.toLowerCase().includes(text))));
}

export function countGroups(songs: Song[]): { group: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of songs) counts.set(s.group ?? NO_GROUP, (counts.get(s.group ?? NO_GROUP) ?? 0) + 1);
  return [...counts].map(([group, count]) => ({ group, count }))
    .sort((a, b) => Number(a.group === NO_GROUP) - Number(b.group === NO_GROUP) || b.count - a.count);
}

export const groupColor = (group: string | null) => (group && familyOf(group)?.color) || 'var(--none)';
