import { branchesOf, keyOf, pickName, type Branch } from './genreTree.ts';
import { familyName, filterSongs, NO_FILTERS, type GenrePick, type Song, type Source } from './library.ts';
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

/** One card on the mixing desk. Its channels are the playlists it makes: one, or several when it is split further. */
export interface Card extends Channel { channels: Channel[] }

const sortCards = <T extends Channel>(cards: T[]) => cards.sort((a, b) => Number(!a.pick) - Number(!b.pick) || b.songs.length - a.songs.length);

/** The genres on one level of the split: the top, or what is below the pick. Songs that cannot be sorted come last. */
export function cardsOf(songs: Song[], by: SplitBy, below: GenrePick | null, opened: GenrePick[]): Card[] {
  const isOpen = new Set(opened.map(keyOf));
  const channelsIn = ({ pick, songs: inside }: Branch): Channel[] =>
    isOpen.has(keyOf(pick)) ? branchesOf(inside, pick).flatMap(channelsIn) : [{ key: keyOf(pick), pick, songs: inside }];
  const toCard = (branch: Branch): Card => ({ key: keyOf(branch.pick), ...branch, channels: channelsIn(branch) });
  if (below) return sortCards(branchesOf(filterSongs(songs, { ...NO_FILTERS, genre: below }), below).map(toCard));

  const top = Map.groupBy(songs, song => by === 'family' ? familyName(song) : song.group);
  return sortCards([...top].map(([id, inside]) => {
    if (id) return toCard({ pick: { kind: by, id }, songs: inside });
    const unsorted: Channel = { key: UNSORTED, pick: null, songs: inside };
    return { ...unsorted, channels: [unsorted] };
  }));
}

/** Every playlist that the split can make, biggest first. */
export const channelsOf = (songs: Song[], by: SplitBy, opened: GenrePick[] = []) => sortCards(cardsOf(songs, by, null, opened).flatMap(c => c.channels));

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

/** How many of the playlists of a card are on, out of those that have songs to move. */
export function countOn(card: Card, choices: SplitChoices): { on: number; of: number } {
  const usable = card.channels.filter(c => c.pick && c.songs.some(s => goesIn(s, choices)));
  return { on: usable.filter(c => isOn(c, choices)).length, of: usable.length };
}

export const switchAll = (channels: Channel[], on: boolean, choices: SplitChoices): SplitChoices =>
  ({ ...choices, switched: { ...choices.switched, ...Object.fromEntries(channels.map(c => [c.key, on])) } });

export function planSplit(source: string, channels: Channel[], choices: SplitChoices): NewPlaylist[] {
  return channels.filter(c => isOn(c, choices)).map(c => ({
    name: `${source}: ${pickName(c.pick!)}`,
    trackIds: c.songs.filter(s => goesIn(s, choices)).map(s => s.track.id),
  }));
}
