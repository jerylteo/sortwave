import { genreLabel } from '@sortwave/genre';
import type { SpotifyTrack } from '@sortwave/spotify';
import { logActivity } from './activity.ts';
import { db, getSetting, overrideKey, saveSettings, type Override } from './db.ts';
import { isGuess, type Song } from './library.ts';

/** A genre that the user set, with what undo puts back. */
export interface GenreChange {
  /** Null when the user went back to the genre that was found. */
  genre: string | null;
  tracks: SpotifyTrack[];
  before: Override[];
  keys: string[];
}

/** Counts the genre changes that are in no export yet. */
const addUnsaved = async (count: number) => saveSettings({ unsavedGenres: Math.max(0, (await getSetting('unsavedGenres') ?? 0) + count) });

export async function changeGenre(tracks: SpotifyTrack[], genre: string | null): Promise<GenreChange> {
  // Without this, a browser that runs low on space may delete the genres. It can refuse, and then an export is the only copy.
  void navigator.storage?.persist?.().catch(() => {});
  const keys = [...new Set(tracks.map(overrideKey))];
  const before = await db.transaction('rw', db.overrides, db.settings, async () => {
    const old = await db.overrides.where('key').anyOf(keys).toArray();
    await (genre ? db.overrides.bulkPut(keys.map(key => ({ key, genre }))) : db.overrides.bulkDelete(keys));
    await addUnsaved(keys.length);
    return old;
  });
  await logActivity('genre', { id: '', name: genre ? genreLabel(genre) : '' }, tracks.map(t => t.id));
  return { genre, tracks, before, keys };
}

export async function undoGenre({ tracks, before, keys }: GenreChange): Promise<void> {
  await db.transaction('rw', db.overrides, db.settings, async () => {
    await db.overrides.bulkDelete(keys);
    await db.overrides.bulkPut(before);
    await addUnsaved(-keys.length);
  });
  await logActivity('genreUndo', { id: '', name: '' }, tracks.map(t => t.id));
}

/** Two changes that undo takes back together. */
export const joinChanges = (first: GenreChange, second: GenreChange): GenreChange => ({
  genre: second.genre, tracks: [...first.tracks, ...second.tracks],
  before: [...first.before, ...second.before.filter(o => !first.keys.includes(o.key))], keys: [...new Set([...first.keys, ...second.keys])],
});

const artistOf = ({ artists: [first] }: SpotifyTrack) => first && (first.id ?? first.name);

/** The artist's other songs with a guess or no genre. A genre from the song itself or from the user stays as it is. */
export function othersByArtist(songs: Song[], track: SpotifyTrack): Song[] {
  const artist = artistOf(track);
  return artist ? songs.filter(s => (isGuess(s.source) || s.source === 'none') && artistOf(s.track) === artist && overrideKey(s.track) !== overrideKey(track)) : [];
}
