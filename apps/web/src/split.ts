import { branchesOf, keyOf, levelOf, pathTo, pickName, samePick } from './genreTree.ts';
import { filterSongs, NO_FILTERS, type GenrePick, type Song, type Source } from './library.ts';
import type { Playlist, Split } from './db.ts';
import { freeName, type NewPlaylist } from './writes.ts';

/** A genre to show and to make a playlist from. Null stands for the songs that cannot be sorted. */
export type Pick = GenrePick | null;
export interface Card { pick: Pick; songs: Song[] }

export const NOT_SORTED = 'Not sorted';
export const cardKey = (pick: Pick) => pick ? keyOf(pick) : 'unsorted';

/** Genres taken from the artist's other songs or from the artist's name alone. */
const WEAK: Source[] = ['inferred', 'name'];
export const isWeak = (song: Song) => WEAK.includes(song.source);

export const songsOf = (songs: Song[], pick: Pick) => pick ? filterSongs(songs, { ...NO_FILTERS, genre: pick }) : songs.filter(s => !s.group);

const biggestFirst = (cards: Card[]) => cards.sort((a, b) => Number(!a.pick) - Number(!b.pick) || b.songs.length - a.songs.length);

/** The genres on one level: the top, or what is below the pick. Songs that cannot be sorted come last. */
export function cardsOf(songs: Song[], below: Pick): Card[] {
  if (below) return biggestFirst(branchesOf(songsOf(songs, below), below));
  const unsorted = songsOf(songs, null);
  return biggestFirst([...levelOf(songs, null).branches, ...unsorted.length ? [{ pick: null, songs: unsorted }] : []]);
}

/** Whether the pick is this genre or one below it. */
export const isWithin = (pick: Pick, genre: Pick) => pick && genre ? pathTo(pick).some(step => samePick(step, genre)) : pick === genre;

/** Picks or drops a genre. A song goes to one playlist, so a genre and its subgenres are not picked together: the last pick counts. */
export function togglePick(picked: Pick[], pick: Pick): Pick[] {
  if (picked.some(p => samePick(p, pick))) return picked.filter(p => !samePick(p, pick));
  return [...picked.filter(p => !isWithin(p, pick) && !isWithin(pick, p)), pick];
}

/** The songs of these genres in the order of the full list. */
export function songsIn(picked: Pick[], songs: Song[]): Song[] {
  const inside = new Set(picked.flatMap(pick => songsOf(songs, pick)));
  return songs.filter(s => inside.has(s));
}

/** One playlist for each picked genre that has songs, biggest first. */
export const planSplit = (source: { id: string; name: string }, songs: Song[], picked: Pick[]): NewPlaylist[] =>
  biggestFirst(picked.map(pick => ({ pick, songs: songsOf(songs, pick) }))).filter(c => c.songs.length).map(c => ({
    name: `${source.name}: ${c.pick ? pickName(c.pick) : NOT_SORTED}`,
    splitKey: `${source.id}|${cardKey(c.pick)}`,
    trackIds: c.songs.map(s => s.track.id),
  }));

export interface SplitPlan {
  create: NewPlaylist[];
  /** Playlists from an earlier split, with the songs they do not have yet. That can be none. */
  update: { playlist: Playlist; trackIds: string[]; splitKey?: string }[];
}

/** Finds the playlists that an earlier split made: by the stored link, or by name when there is none, such as after logging out. */
export function matchEarlier(plan: NewPlaylist[], links: Split[], own: Playlist[], songs: Song[]): SplitPlan {
  const linked = new Map(links.map(l => [l.key, l.playlistId]));
  const has = new Map(songs.map(s => [s.track.id, new Set([...s.playlistIds, ...s.leftOutIds])]));
  const used = new Set<string>();
  const result: SplitPlan = { create: [], update: [] };
  for (const item of plan) {
    const free = own.filter(p => !used.has(p.id));
    const playlist = free.find(p => p.id === linked.get(item.splitKey!)) ?? free.find(p => p.name === freeName(item.name, new Set()));
    if (!playlist) {
      result.create.push(item);
      continue;
    }
    used.add(playlist.id);
    result.update.push({ playlist, splitKey: item.splitKey, trackIds: item.trackIds.filter(id => !has.get(id)?.has(playlist.id)) });
  }
  return result;
}
