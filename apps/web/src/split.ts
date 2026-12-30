import { branchesOf, keyOf, levelOf, pickName, type Branch } from './genreTree.ts';
import { familyName, filterSongs, NO_FILTERS, type GenrePick, type Song, type Source } from './library.ts';
import type { Playlist, Split } from './db.ts';
import { freeName, type NewPlaylist } from './writes.ts';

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
export function cardsOf(songs: Song[], below: GenrePick | null, opened: GenrePick[]): Card[] {
  const isOpen = new Set(opened.map(keyOf));
  const channelsIn = ({ pick, songs: inside }: Branch): Channel[] =>
    isOpen.has(keyOf(pick)) ? branchesOf(inside, pick).flatMap(channelsIn) : [{ key: keyOf(pick), pick, songs: inside }];
  const toCard = (branch: Branch): Card => ({ key: keyOf(branch.pick), ...branch, channels: channelsIn(branch) });
  if (below) return sortCards(branchesOf(filterSongs(songs, { ...NO_FILTERS, genre: below }), below).map(toCard));

  const unsorted: Channel = { key: UNSORTED, pick: null, songs: songs.filter(s => !s.group) };
  const cards = levelOf(songs, null).branches.map(toCard);
  return sortCards(unsorted.songs.length ? [...cards, { ...unsorted, channels: [unsorted] }] : cards);
}

/** Every playlist that the split can make, biggest first. */
export const channelsOf = (songs: Song[], opened: GenrePick[] = []) => sortCards(cardsOf(songs, null, opened).flatMap(c => c.channels));

/** The cards whose songs are listed. Starts with the first card, also when the chosen ones are gone after a genre change. */
export function shownCards(cards: Card[], shown: string[] | null): Card[] {
  const found = cards.filter(c => shown?.includes(c.key));
  return found.length || shown?.length === 0 ? found : cards.slice(0, 1);
}

/** The songs of these cards in the order of the full list, or all songs when there are no cards. */
export function songsIn(cards: Card[], songs: Song[]): Song[] {
  if (!cards.length) return songs;
  const inside = new Set(cards.flatMap(c => c.songs));
  return songs.filter(s => inside.has(s));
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

/** How many of the playlists of a card are on, out of those that have songs to move. */
export function countOn(card: Card, choices: SplitChoices): { on: number; of: number } {
  const usable = card.channels.filter(c => c.pick && c.songs.some(s => goesIn(s, choices)));
  return { on: usable.filter(c => isOn(c, choices)).length, of: usable.length };
}

export const switchAll = (channels: Channel[], on: boolean, choices: SplitChoices): SplitChoices =>
  ({ ...choices, switched: { ...choices.switched, ...Object.fromEntries(channels.map(c => [c.key, on])) } });

export function planSplit(source: { id: string; name: string }, channels: Channel[], choices: SplitChoices): NewPlaylist[] {
  return channels.filter(c => isOn(c, choices)).map(c => ({
    name: `${source.name}: ${pickName(c.pick!)}`,
    splitKey: `${source.id}|${c.key}`,
    trackIds: c.songs.filter(s => goesIn(s, choices)).map(s => s.track.id),
  }));
}

export interface SplitPlan {
  create: NewPlaylist[];
  /** Playlists from an earlier split, with the songs they do not have yet. That can be none. */
  update: { playlist: Playlist; trackIds: string[] }[];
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
    result.update.push({ playlist, trackIds: item.trackIds.filter(id => !has.get(id)?.has(playlist.id)) });
  }
  return result;
}
