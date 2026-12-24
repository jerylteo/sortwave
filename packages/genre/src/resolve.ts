import { normaliseName, type Found, type Hit, type Wanted } from './file.ts';
import { groupOf, OTHER } from './groups.ts';

export interface Lookup { isrc: string | null; artists: { id: string | null; name: string }[] }

export function wantedFor(tracks: Lookup[]): Wanted {
  const artists = tracks.flatMap(t => t.artists);
  return {
    isrcs: new Set(tracks.flatMap(t => t.isrc ?? [])),
    artistIds: new Set(artists.flatMap(a => a.id ?? [])),
    names: new Set(artists.map(a => normaliseName(a.name)).filter(Boolean)),
  };
}

/** Tries the ISRC, then the Spotify artist IDs, then the artist names. */
export function resolveHit(track: Lookup, found: Found): Hit | null {
  const byIsrc = track.isrc && found.byIsrc.get(track.isrc);
  if (byIsrc) return byIsrc;
  for (const artist of track.artists) {
    const hit = artist.id && found.byArtistId.get(artist.id);
    if (hit) return hit;
  }
  for (const artist of track.artists) {
    const hit = found.byName.get(normaliseName(artist.name));
    if (hit) return { level: 'name', genres: hit.genres };
  }
  return null;
}

/** Where the artists of a song are from. Empty when MusicBrainz does not say. */
export function resolveCountries(track: Lookup, { countries }: Found): string[] {
  const fromArtists = track.artists.flatMap(a => (a.id && countries.byArtistId.get(a.id)) || []);
  const fromSong = (track.isrc && countries.byIsrc.get(track.isrc)) || [];
  return [...new Set([...fromArtists, ...fromSong])];
}

/** The one genre to show and sort by. Prefers a genre in a group over a vague one. */
export function mainGenre(genres: string[]): string | null {
  const rank = (genre: string) => {
    const group = groupOf(genre);
    return group === null ? 2 : group === OTHER ? 1 : 0;
  };
  return [...genres].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
