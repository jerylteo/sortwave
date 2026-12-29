import { useEffect, useState } from 'react';
import { GenreNotice, useGenres } from './GenreNotice.tsx';
import type { Writes } from './useWrites.ts';
import { WriteNotice } from './WriteNotice.tsx';

/** What was changed just now, the newest last. Small screens only show the newest until it is closed. */
export function Toasts({ writes, onDetails }: { writes: Writes; onDetails: () => void }) {
  const { last } = useGenres();
  const { busy, created, removed, chosen, filed, skipped, error, waiting } = writes;
  const [genreIsNewest, setGenreIsNewest] = useState(false);
  useEffect(() => setGenreIsNewest(false), [busy, created, removed, chosen, filed, skipped, error, waiting]);
  useEffect(() => { if (last) setGenreIsNewest(true); }, [last]);
  const notices = [
    <div key="genre" className="toast"><GenreNotice onDetails={onDetails} /></div>,
    <div key="write" className="toast"><WriteNotice writes={writes} onDetails={onDetails} /></div>,
  ];
  return <div className="toasts">{genreIsNewest ? notices.reverse() : notices}</div>;
}
