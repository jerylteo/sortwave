import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { families, genreLabel, OTHER } from '@sortwave/genre';
import { number, percent, songCount, tip } from '../format.ts';
import { countBy, familyColor, familyName, filterSongs, inkOn, isFaded, NO_FILTERS, pickFamily, type GenrePick, type Song } from '../library.ts';

const TURN = Math.PI * 2;
const RINGS = { family: [76, 126], group: [128, 170], genre: [172, 208] } as const;
const OPACITY = { family: 1, group: 0.8, genre: 0.52 } as const;
const GROOVES = [86, 96, 106, 116, 138, 149, 160, 181, 190, 199, 214];
/** Thinner slices are too small to see or click, so they are left blank. */
const MIN_SLICE = TURN / 360 * 0.6;
const MIN_LABEL = TURN * 0.075;
const TOP_GENRES = 7;

interface Slice { ring: keyof typeof RINGS; pick: GenrePick; family: string | null; group?: string; genre?: string; count: number; start: number; angle: number }
interface Props { songs: Song[]; picked: GenrePick | null; moving: boolean; onPick: (pick: GenrePick) => void }

const label = (pick: GenrePick) => pick.kind === 'genre' ? genreLabel(pick.id) : pick.id;
const samePick = (a: GenrePick | null, b: GenrePick) => a?.kind === b.kind && a.id === b.id;

function arc(inner: number, outer: number, start: number, angle: number): string {
  const end = start + Math.min(angle, TURN - 0.0005);
  const point = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
  const large = end - start > Math.PI ? 1 : 0;
  return `M${point(inner, start)}L${point(outer, start)}A${outer} ${outer} 0 ${large} 1 ${point(outer, end)}L${point(inner, end)}A${inner} ${inner} 0 ${large} 0 ${point(inner, start)}Z`;
}

/** Families in a fixed order, with their groups and exact genres inside the same angle. */
function slicesOf(songs: Song[]): Slice[] {
  const slices: Slice[] = [];
  const perSong = TURN / songs.length;
  let familyStart = 0;
  for (const family of [...families.map(f => f.name), null]) {
    const inFamily = songs.filter(s => familyName(s) === family);
    if (!inFamily.length) continue;
    const pick: GenrePick = family ? { kind: 'family', id: family } : { kind: 'group', id: OTHER };
    slices.push({ ring: 'family', pick, family, group: family ? undefined : OTHER, count: inFamily.length, start: familyStart, angle: inFamily.length * perSong });
    let groupStart = familyStart;
    for (const { id: group, count } of countBy(inFamily, s => s.group)) {
      slices.push({ ring: 'group', pick: { kind: 'group', id: group }, family, group, count, start: groupStart, angle: count * perSong });
      let genreStart = groupStart;
      for (const { id: genre, count: n } of countBy(inFamily, s => s.group === group ? s.genre : null)) {
        slices.push({ ring: 'genre', pick: { kind: 'genre', id: genre }, family, group, genre, count: n, start: genreStart, angle: n * perSong });
        genreStart += n * perSong;
      }
      groupStart += count * perSong;
    }
    familyStart += inFamily.length * perSong;
  }
  return slices;
}

/** Every genre on one record: families in the middle, exact genres at the edge. Drag it to spin it. */
export function GenreRecord({ songs, picked, moving, onPick }: Props) {
  const sorted = songs.filter(s => s.group);
  const chosen = picked ? filterSongs(songs, { ...NO_FILTERS, genre: picked }) : sorted;
  const top = countBy(picked && picked.kind !== 'genre' ? chosen : sorted, s => s.genre).slice(0, TOP_GENRES);
  const { angle, dragged, handlers } = useSpin(moving);
  const slices = slicesOf(sorted);
  const labelColor = picked ? familyColor(pickFamily(picked)) : 'var(--sun)';
  const labelInk = inkOn(picked && pickFamily(picked));

  if (!sorted.length) return <p className="dim">No song in this selection has a genre to sort by.</p>;
  return <div className="record">
    <svg viewBox="-222 -222 444 444" role="group" aria-label="Genre record" {...handlers}>
      <circle r="220" className="vinyl" />
      <g transform={`rotate(${angle.toFixed(2)})`}>
        <Slices slices={slices} total={sorted.length} picked={picked} onPick={pick => { if (!dragged.current) onPick(pick); }} />
        {GROOVES.map(r => <circle key={r} r={r} className="groove" />)}
        <path d="M0 -213A213 213 0 0 1 60 -204.4" className="shine" />
        {slices.filter(s => s.ring === 'family' && s.family && s.angle > MIN_LABEL).map(({ family, start, angle: size }) => {
          const x = 101 * Math.sin(start + size / 2), y = -101 * Math.cos(start + size / 2);
          return <text key={family} x={x} y={y} transform={`rotate(${-angle.toFixed(2)} ${x} ${y})`} className="slice-name"
            fill={isFaded(picked, { family }) ? 'var(--dim)' : inkOn(family)}>{family}</text>;
        })}
      </g>
      <circle r="72" fill={labelColor} />
      <circle cy="-48" r="6" className="vinyl" />
      <text y="3" className="record-count" fill={labelInk}>{number(chosen.length)}</text>
      <text y="26" className="record-name" fill={labelInk}>
        {(picked ? wrapWords(label(picked)) : ['with a genre']).map((line, i) => <tspan key={line} x="0" dy={i ? 17 : 0}>{line}</tspan>)}
      </text>
    </svg>
    <div>
      <h3>Top exact genres</h3>
      <div className="ranks">{top.map(({ id, count }) => {
        const pick: GenrePick = { kind: 'genre', id };
        return <button key={id} aria-pressed={samePick(picked, pick)} onClick={() => onPick(pick)} style={{ '--c': familyColor(pickFamily(pick)), '--share': count / top[0]!.count } as CSSProperties}>
          <span>{genreLabel(id)}</span><span className="count">{number(count)}</span><span className="meter" />
        </button>;
      })}</div>
    </div>
  </div>;
}

function wrapWords(name: string): string[] {
  const space = name.lastIndexOf(' ');
  return name.length > 13 && space > 0 ? [name.slice(0, space), name.slice(space + 1)] : [name];
}

interface SlicesProps { slices: Slice[]; total: number; picked: GenrePick | null; onPick: (pick: GenrePick) => void }

/** Kept apart so that a spinning record does not draw its slices again. */
const Slices = memo(function Slices({ slices, total, picked, onPick }: SlicesProps) {
  return slices.filter(s => s.angle >= MIN_SLICE).map(({ ring, pick, family, group, genre, count, start, angle }) => {
    const [inner, outer] = RINGS[ring];
    const name = label(pick);
    return <path key={`${ring} ${pick.id} ${start.toFixed(4)}`} d={arc(inner, outer, start, angle)}
      fill={familyColor(family)} fillOpacity={OPACITY[ring]} opacity={isFaded(picked, { family, group, genre }) ? 0.22 : 1}
      // The list beside the record holds the biggest exact genres, so the edge stays out of the tab order.
      role="button" tabIndex={genre ? -1 : 0} aria-pressed={samePick(picked, pick)} aria-label={`${name}, ${songCount(count)}`}
      data-tip={tip(songCount(count), name, `${percent(count, total)} of songs with a genre`)}
      onClick={() => onPick(pick)}
      onKeyDown={e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onPick(pick);
      }} />;
  });
}, (a, b) => a.picked === b.picked && a.total === b.total && a.slices.length === b.slices.length
  && a.slices.every((s, i) => s.count === b.slices[i]!.count && s.pick.id === b.slices[i]!.pick.id));

/** Spinning with the mouse. Touch is left alone, because it scrolls the page. */
function useSpin(moving: boolean) {
  const [angle, setAngle] = useState(0);
  const speed = useRef(0);
  const frame = useRef(0);
  const last = useRef<number | null>(null);
  const travelled = useRef(0);
  const dragged = useRef(false);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const pointerAngle = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180 / Math.PI;
  };
  const coast = () => {
    speed.current *= 0.96;
    if (Math.abs(speed.current) < 0.05) return;
    setAngle(a => a + speed.current);
    frame.current = requestAnimationFrame(coast);
  };
  const release = () => {
    if (last.current === null) return;
    last.current = null;
    if (moving && dragged.current) coast();
  };
  return {
    angle, dragged,
    handlers: {
      onPointerDown(e: PointerEvent<SVGSVGElement>) {
        dragged.current = false;
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        cancelAnimationFrame(frame.current);
        last.current = pointerAngle(e);
        travelled.current = speed.current = 0;
      },
      onPointerMove(e: PointerEvent<SVGSVGElement>) {
        if (last.current === null) return;
        if (!e.buttons) return release();
        const now = pointerAngle(e);
        const change = ((now - last.current + 540) % 360) - 180;
        last.current = now;
        speed.current = change;
        travelled.current += Math.abs(change);
        if (travelled.current > 4) dragged.current = true;
        setAngle(a => a + change);
      },
      onPointerUp: release,
      onPointerLeave: release,
    },
  };
}
