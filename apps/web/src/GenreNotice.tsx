import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { genreLabel } from '@sortwave/genre';
import type { SpotifyTrack } from '@sortwave/spotify';
import { songCount } from './format.ts';
import { changeGenre, joinChanges, othersByArtist, undoGenre, type GenreChange } from './genreChanges.ts';
import type { Song } from './library.ts';

interface Genres {
  last: GenreChange | null;
  /** Null goes back to the genre that was found. */
  set: (tracks: SpotifyTrack[], genre: string | null) => Promise<void>;
  /** The artist's other songs that could take the same genre. */
  others: (track: SpotifyTrack) => Song[];
  /** Gives the artist's other songs the genre that was just set. */
  extend: () => Promise<void>;
  undo: () => Promise<void>;
  dismiss: () => void;
}

const Context = createContext<Genres | null>(null);
export const useGenres = () => useContext(Context)!;

export function GenreProvider({ songs, children }: { songs: Song[]; children: ReactNode }) {
  const [last, setLast] = useState<GenreChange | null>(null);
  const value = useMemo((): Genres => {
    const others = (track: SpotifyTrack) => othersByArtist(songs, track);
    return {
      last, others,
      set: async (tracks, genre) => setLast(await changeGenre(tracks, genre)),
      async extend() {
        if (last) setLast(joinChanges(last, await changeGenre(others(last.tracks[0]!).map(s => s.track), last.genre)));
      },
      async undo() {
        if (last) await undoGenre(last);
        setLast(null);
      },
      dismiss: () => setLast(null),
    };
  }, [last, songs]);
  return <Context value={value}>{children}</Context>;
}

/** Says which genre was set, with undo. */
export function GenreNotice({ onDetails }: { onDetails: () => void }) {
  const { last, others, extend, undo, dismiss } = useGenres();
  if (!last) return null;
  const [track] = last.tracks;
  const artist = track!.artists[0]?.name;
  const more = last.genre && last.tracks.length === 1 ? others(track!).length : 0;
  const what = last.tracks.length === 1 ? track!.name : `${songCount(last.tracks.length)} by ${artist}`;
  return <div className="notice good" role="status">
    <span>{last.genre ? `Set ${what} to ${genreLabel(last.genre)}.` : `${what} is back to the genre that was found.`}</span>
    <span className="actions">
      {more > 0 && <button className="btn" onClick={extend}>Also set {more} more by {artist}</button>}
      <button className={more ? 'btn alt' : 'btn'} onClick={undo}>Undo</button><button className="btn alt" onClick={onDetails}>Details</button><button className="btn alt" onClick={dismiss}>Close</button>
    </span>
  </div>;
}
