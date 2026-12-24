import type { CSSProperties } from 'react';
import { number, percent } from '../format.ts';
import { countBy, isGuess, SOURCE_LABELS, type Song, type Source } from '../library.ts';

/** How each genre was found. Guesses are striped. */
export function Sources({ songs, picked, onPick }: { songs: Song[]; picked: string; onPick: (source: string) => void }) {
  const counts = new Map(countBy(songs, s => s.source).map(c => [c.id, c.count]));
  const sources = (Object.keys(SOURCE_LABELS) as Source[]).filter(s => counts.has(s));
  return <div className="sources">{sources.map(source => {
    const count = counts.get(source)!;
    return <button key={source} className={isGuess(source) ? 'guess' : source === 'none' || source === 'waiting' ? 'empty' : ''}
      aria-pressed={picked === source || (picked === 'guess' && isGuess(source))} onClick={() => onPick(source)}
      style={{ '--share': count / songs.length } as CSSProperties}>
      <span>{SOURCE_LABELS[source]}</span>
      <span className="count"><b>{number(count)}</b> <span className="dim">{percent(count, songs.length)}</span></span>
      <span className="track"><i /></span>
    </button>;
  })}</div>;
}
