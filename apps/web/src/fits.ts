import { familyName, type Song } from './library.ts';
import { isWeak } from './split.ts';

/** A playlist needs this many songs with a genre before it says anything about taste. */
const MIN_SONGS = 5;
/** A genre group has to hold this share of the playlist. */
const MIN_SHARE = 0.15;
/** One artist adds at most this many songs to the score, so that a favourite does not fill the list. */
const MOST_BY_ARTIST = 3;

const recording = ({ track }: Song) => track.isrc ?? `${track.name} ${track.artists[0]?.name}`.toLowerCase();

/** Songs from the rest of the library that suit a playlist, best first. Exact genre counts most, then its group, its family and the artist. */
export function songsThatFit(songs: Song[], playlistId: string): Song[] {
  const inside = songs.filter(s => s.playlistIds.includes(playlistId));
  const known = inside.filter(s => s.group);
  if (known.length < MIN_SONGS) return [];
  const share = (key: (song: Song) => string | null | undefined, among = known) => {
    const counts = new Map<string, number>();
    for (const song of among) {
      const id = key(song);
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return (song: Song) => counts.get(key(song) ?? '') ?? 0;
  };
  const genre = share(s => s.genre), group = share(s => s.group), family = share(familyName), artist = share(s => s.track.artists[0]?.name, inside);
  const present = new Set(inside.map(recording));
  return songs
    .filter(s => s.group && !isWeak(s) && !s.playlistIds.includes(playlistId) && !present.has(recording(s)) && group(s) / known.length >= MIN_SHARE)
    .map(song => ({ song, score: (genre(song) * 2 + group(song) + family(song) / 2) / known.length + Math.min(artist(song), MOST_BY_ARTIST) * 0.1 }))
    .sort((a, b) => b.score - a.score).map(s => s.song);
}
