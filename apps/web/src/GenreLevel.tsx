import { memo, useEffect, useRef, type CSSProperties } from 'react';
import { number, songCount } from './format.ts';
import { canOpen, keyOf, levelOf, pickLabel, samePick } from './genreTree.ts';
import { familyColor, pickFamily, type GenrePick, type Song } from './library.ts';

interface Props { songs: Song[]; picked: GenrePick | null; onPick: (pick: GenrePick | null) => void }

/** The genres one step below the picked one, and the way back up. A spinning record does not draw it again. */
export const GenreLevel = memo(function GenreLevel({ songs, picked, onPick }: Props) {
  const nav = useRef<HTMLElement>(null);
  // The clicked button can be gone from the new list, so keep keyboard users in the same place.
  useEffect(() => {
    if (picked && document.activeElement === document.body) nav.current?.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
  }, [picked]);
  const { path, branches } = levelOf(songs, picked);
  const biggest = branches[0]?.songs.length ?? 1;
  return <div className="level">
    <nav ref={nav} aria-label="Genre path" className="path">
      <button className="link" onClick={() => onPick(null)} aria-current={path.length ? undefined : 'true'}>All genres</button>
      {path.map((step, i) => <span key={keyOf(step)}><span aria-hidden="true"> › </span>
        <button className="link" onClick={() => onPick(step)} aria-current={i === path.length - 1 ? 'true' : undefined}>{pickLabel(step)}</button></span>)}
    </nav>
    <div className="ranks">{branches.map(({ pick, songs: inside }) => {
      const opens = canOpen(inside, pick);
      return <button key={keyOf(pick)} aria-pressed={samePick(picked, pick)} onClick={() => onPick(pick)}
        aria-label={`${pickLabel(pick)}, ${songCount(inside.length)}${opens ? ', has subgenres' : ''}`}
        style={{ '--c': familyColor(pickFamily(pick)), '--share': inside.length / biggest } as CSSProperties}>
        <span>{pickLabel(pick)}</span><span className="count">{number(inside.length)}{opens && <span aria-hidden="true"> ›</span>}</span><span className="meter" />
      </button>;
    })}</div>
  </div>;
});
