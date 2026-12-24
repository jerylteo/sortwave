import { branchesOf, keyOf, pickName, type Branch } from './genreTree.ts';
import { familyName, type GenrePick, type Song, type Source } from './library.ts';
import type { NewPlaylist } from './writes.ts';

export type SplitBy = 'family' | 'group';
export interface Channel {
  key: string;
  /** Null holds the songs that cannot be sorted. They stay out of the split. */
  pick: GenrePick | null;
  songs: Song[];
}
const UNSORTED = 'unsorted';

/** Genres taken from the artist's other songs or from the artist's name alone. */
const WEAK: Source[] = ['inferred', 'name'];
export const isWeak = (song: Song) => WEAK.includes(song.source);

/** Genres with one or two songs start switched off. */
const MIN_SONGS = 3;

/** Biggest first, with the songs that cannot be sorted last. Opened channels make way for their subgenres. */
export function channelsOf(songs: Song[], by: SplitBy, opened: GenrePick[] = []): Channel[] {
  const isOpen = new Set(opened.map(keyOf));
  const top = Map.groupBy(songs, song => by === 'family' ? familyName(song) : song.group);
  const channels: Channel[] = [];
  const add = ({ pick, songs: inside }: Branch) => {
    if (isOpen.has(keyOf(pick))) branchesOf(inside, pick).forEach(add);
    else channels.push({ key: keyOf(pick), pick, songs: inside });
  };
  for (const [id, inside] of top) {
    if (id) add({ pick: { kind: by, id }, songs: inside });
    else channels.push({ key: UNSORTED, pick: null, songs: inside });
  }
  return channels.sort((a, b) => Number(!a.pick) - Number(!b.pick) || b.songs.length - a.songs.length);
}

export interface SplitChoices {
  /** Channels the user switched on or off, by key. */
  switched: Record<string, boolean>;
  leftOut: Set<string>;
  includeWeak: boolean;
}

export const goesIn = (song: Song, { leftOut, includeWeak }: SplitChoices) => !leftOut.has(song.track.id) && (includeWeak || !isWeak(song));

export function isOn(channel: Channel, choices: SplitChoices): boolean {
  if (!channel.pick) return false;
  const count = channel.songs.filter(s => goesIn(s, choices)).length;
  return count > 0 && (choices.switched[channel.key] ?? count >= MIN_SONGS);
}

export function planSplit(source: string, channels: Channel[], choices: SplitChoices): NewPlaylist[] {
  return channels.filter(c => isOn(c, choices)).map(c => ({
    name: `${source}: ${pickName(c.pick!)}`,
    trackIds: c.songs.filter(s => goesIn(s, choices)).map(s => s.track.id),
  }));
}
