import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { percent, songCount, tip } from '../format.ts';
import { countBy, familyColor, familyName, isFaded, type GenrePick, type Song } from '../library.ts';
import { useElementSize } from '../useElementSize.ts';

const WIDE = 980;
const MOST_ON_PHONE = 8;
const LIGHT = 8; // pixels, the same as in the stylesheet
const LABEL = 24;
const UNITS = [1, 2, 3, 4, 5, 10, 20, 50, 100, 200, 500, 1000];

interface Props {
  songs: Song[];
  picked: GenrePick | null;
  onPick: (pick: GenrePick) => void;
  /** The text at the top left, which the towers must not cover. */
  text: RefObject<HTMLElement | null>;
}

/** Main genres as equaliser towers that stand on the horizon, smallest on the left. */
export function Towers({ songs, picked, onPick, text }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const [sizeRef, size] = useElementSize();
  const [unit, setUnit] = useState(1);
  const all = countBy(songs, familyName);
  const towers = all.slice(0, size.width >= WIDE ? all.length : MOST_ON_PHONE).reverse();
  const known = songs.filter(s => s.group).length;
  const counts = towers.map(t => t.count).join();
  const heading = text.current?.textContent;

  // The tallest scale that keeps every tower below the page header and clear of the text.
  useLayoutEffect(() => {
    const element = row.current, box = text.current?.getBoundingClientRect();
    if (!element || !box) return;
    const biggest = Math.max(1, ...towers.map(t => t.count));
    const base = element.getBoundingClientRect().bottom;
    const underText = base - box.bottom - LABEL;
    let room = base - box.top - LABEL;
    [...element.children].forEach((tower, i) => {
      if (tower.getBoundingClientRect().left < box.right) room = Math.min(room, underText * biggest / towers[i]!.count);
    });
    setUnit(UNITS.find(u => Math.ceil(biggest / u) * LIGHT <= Math.max(room, 60)) ?? UNITS.at(-1)!);
  }, [counts, size.width, size.height, heading]);

  return <>
    <div className="towers-base" id="horizon"><div className="wrap" ref={sizeRef}>
      <div className="towers" ref={row}>{towers.map(({ id, count }, i) => {
        const share = `${percent(count, known)} of songs with a genre`;
        return <button key={id} className="tower" onClick={() => onPick({ kind: 'family', id })}
          aria-pressed={picked?.kind === 'family' && picked.id === id} 
          data-faded={isFaded(picked, { family: id })} data-tip={tip(songCount(count), id, share)}
          style={{ '--c': familyColor(id), '--lights': Math.ceil(count / unit), '--order': i } as CSSProperties}>
          <span className="tower-count">{count}<span className="sr-only"> {count === 1 ? 'song' : 'songs'}, </span></span><i /><span className="tower-name">{id}<span className="sr-only">, {share}</span></span>
        </button>;
      })}</div>
    </div></div>
    <p className="towers-key wrap"><span>
      {unit === 1 ? 'Each light is one song.' : `Each light is up to ${unit} songs.`}
      {all.length > towers.length && ` These are the ${towers.length} biggest of ${all.length} main genres.`} Pick a tower to filter the page.
    </span></p>
  </>;
}
