import { familyOf } from '@sortwave/genre';
import { familyName, type Song, type Source } from './library.ts';
import type { NewPlaylist } from './writes.ts';

export type SplitBy = 'family' | 'group';
export interface Channel {
  /** Null holds the songs that cannot be sorted. They stay out of the split. */
  name: string | null;
  family: string | null;
  songs: Song[];
}

/** Genres taken from the artist's other songs or from the artist's name alone. */
const WEAK: Source[] = ['inferred', 'name'];
export const isWeak = (song: Song) => WEAK.includes(song.source);

/** Genres with one or two songs start switched off. */
const MIN_SONGS = 3;

/** Biggest first, with the songs that cannot be sorted last. */
export function channelsOf(songs: Song[], by: SplitBy): Channel[] {
  const channels = new Map<string | null, Channel>();
  for (const song of songs) {
    const family = familyName(song);
    const name = by === 'family' ? family : song.group;
    const channel = channels.get(name) ?? { name, family: by === 'family' ? family : (name && familyOf(name)?.name) || null, songs: [] };
    channel.songs.push(song);
    channels.set(name, channel);
  }
  return [...channels.values()].sort((a, b) => Number(!a.name) - Number(!b.name) || b.songs.length - a.songs.length);
}

export interface SplitChoices {
  /** Channels the user switched on or off. */
  switched: Record<string, boolean>;
  leftOut: Set<string>;
  includeWeak: boolean;
}

export const goesIn = (song: Song, { leftOut, includeWeak }: SplitChoices) => !leftOut.has(song.track.id) && (includeWeak || !isWeak(song));

export function isOn(channel: Channel, choices: SplitChoices): boolean {
  if (!channel.name) return false;
  const count = channel.songs.filter(s => goesIn(s, choices)).length;
  return count > 0 && (choices.switched[channel.name] ?? count >= MIN_SONGS);
}

export function planSplit(source: string, channels: Channel[], choices: SplitChoices): NewPlaylist[] {
  return channels.filter(c => isOn(c, choices)).map(c => ({
    name: `${source}: ${c.name}`,
    trackIds: c.songs.filter(s => goesIn(s, choices)).map(s => s.track.id),
  }));
}
