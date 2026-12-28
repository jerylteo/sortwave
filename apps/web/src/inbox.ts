import { familyOf } from '@sortwave/genre';
import type { Destination } from './db.ts';
import { familyName, type Song } from './library.ts';

/** A playlist leans towards a genre when it holds this share of the songs that have one. */
const GROUP_SHARE = 0.4;
const FAMILY_SHARE = 0.6;
const MIN_SONGS = 3;

/** Songs liked since the inbox started that are in none of the user's own playlists, not even one that does not count. Newest first. */
export function newLikes(songs: Song[], ownPlaylists: Set<string>, skipped: Set<string>, since: number): Song[] {
  return songs
    .filter(s => s.likedAt && Date.parse(s.likedAt) >= since && !skipped.has(s.track.id) && ![...s.playlistIds, ...s.leftOutIds].some(id => ownPlaylists.has(id)))
    .sort((a, b) => Date.parse(b.likedAt!) - Date.parse(a.likedAt!));
}

/** Suggests the playlist the user last chose for the genre, or else the one that leans most towards the exact genre, its group or its family. */
export function suggester(songs: Song[], ownPlaylists: Set<string>, destinations: Destination[]): (song: Song) => string | null {
  const totals = new Map<string, number>();
  const counts = new Map<string, Map<string, number>>();
  const add = (name: string, playlistId: string) => {
    const byPlaylist = counts.get(name) ?? new Map<string, number>();
    counts.set(name, byPlaylist.set(playlistId, (byPlaylist.get(playlistId) ?? 0) + 1));
  };
  for (const song of songs) {
    if (!song.group) continue;
    const family = familyOf(song.group)?.name;
    for (const id of song.playlistIds) {
      if (!ownPlaylists.has(id)) continue;
      totals.set(id, (totals.get(id) ?? 0) + 1);
      add(`genre ${song.genre}`, id);
      add(`group ${song.group}`, id);
      if (family) add(`family ${family}`, id);
    }
  }
  const best = (name: string, atLeast: number): string | null => {
    let found: string | null = null, top = 0;
    for (const [id, count] of counts.get(name) ?? []) {
      const total = totals.get(id)!, share = count / total;
      if (total >= MIN_SONGS && share >= atLeast && share > top) [found, top] = [id, share];
    }
    return found;
  };
  const chosen = new Map(destinations.filter(d => ownPlaylists.has(d.playlistId)).map(d => [d.group, d.playlistId]));
  return song => song.group && (chosen.get(song.group) ?? best(`genre ${song.genre}`, GROUP_SHARE) ?? best(`group ${song.group}`, GROUP_SHARE) ?? best(`family ${familyName(song)}`, FAMILY_SHARE));
}

/** Songs that can be filed together, because their genre is no guess. */
export const isSure = (song: Song) => song.source === 'track' || song.source === 'you';
