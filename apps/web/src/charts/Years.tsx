import { useRef, useState, type PointerEvent } from 'react';
import { families } from '@sortwave/genre';
import { number, songCount, tip } from '../format.ts';
import { familyColor, familyName, REST, type Filters, type Song } from '../library.ts';
import { useElementSize } from '../useElementSize.ts';

const HEIGHT = 250;
const LEFT = 42;
const BOTTOM = 28;
const TOP = 12;
const MOST_YEARS = 60;


type Range = Filters['years'];
interface Props { songs: Song[]; /** The whole library, which sets the first and last year. */ all: Song[]; picked: Range; onPick: (years: Range) => void }

const roundStep = (max: number) => [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(step => max / step <= 4) ?? 5000;

export function yearsLabel([from, to]: [number, number]): string {
  if (from === 0) return `${to} or earlier`;
  return from === to ? String(from) : `${from} to ${to}`;
}

/** Songs by release year, stacked by family. Drag across it to filter. */
export function Years({ songs, all, picked, onPick }: Props) {
  const [ref, { width }] = useElementSize();
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const brushFrom = useRef(0);
  const known = all.flatMap(s => s.track.releaseYear ?? []);
  if (!known.length) return <p className="dim">Spotify gave no release years.</p>;

  const last = known.reduce((a, b) => Math.max(a, b));
  const earliest = known.reduce((a, b) => Math.min(a, b));
  const first = Math.max(earliest, last - MOST_YEARS + 1);
  /** The first bar also holds everything before it. */
  const barOf = (song: Song) => Math.max(first, song.track.releaseYear!);
  const toRange = (a: number, b: number): [number, number] => [a === first && earliest < first ? 0 : a, b];

  const bars = Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, total: 0, parts: new Map<string, number>() }));
  for (const song of songs) {
    if (!song.track.releaseYear) continue;
    const bar = bars[barOf(song) - first]!;
    const family = familyName(song) ?? REST;
    bar.total++;
    bar.parts.set(family, (bar.parts.get(family) ?? 0) + 1);
  }
  const max = Math.max(4, ...bars.map(b => b.total));
  const step = roundStep(max);
  const ceiling = Math.ceil(max / step) * step;
  const y = (count: number) => HEIGHT - BOTTOM - (HEIGHT - BOTTOM - TOP) * count / ceiling;
  const slot = Math.max(0, width - LEFT) / bars.length;
  const barWidth = Math.min(slot * 0.72, 24);
  const labelEvery = [1, 2, 5, 10, 20].find(n => slot * n >= 44) ?? 20;
  const shown = brush ?? picked;
  const inRange = (year: number) => !shown || (year >= shown[0] && year <= shown[1]);

  const yearAt = (e: PointerEvent<SVGSVGElement>) =>
    Math.max(first, Math.min(last, first + Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / slot)));
  const finish = () => {
    if (!brush) return;
    setBrush(null);
    const range = toRange(...brush);
    onPick(picked?.join() === range.join() ? null : range);
  };

  return <div ref={ref}>
    <svg className="years" height={HEIGHT} width={width} role="group" aria-label="Songs by release year"
      onPointerDown={e => {
        if (e.button !== 0) return;
        brushFrom.current = yearAt(e);
        setBrush([brushFrom.current, brushFrom.current]);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (!brush) return;
        const year = yearAt(e);
        setBrush([Math.min(brushFrom.current, year), Math.max(brushFrom.current, year)]);
      }}
      onPointerUp={finish} onPointerCancel={() => setBrush(null)}>
      {Array.from({ length: ceiling / step + 1 }, (_, i) => i * step).map(v => <g key={v}>
        <path d={`M${LEFT} ${y(v)}H${width}`} className="gridline" /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{number(v)}</text>
      </g>)}
      {bars.map(({ year, total, parts }, i) => {
        const x = LEFT + i * slot;
        const order = [...families.map(f => f.name), REST].filter(name => parts.has(name));
        const name = i === 0 && earliest < first ? `${year} or earlier` : String(year);
        let below = 0;
        return <g key={year}>
          <g opacity={inRange(year) ? 1 : 0.25}>{order.map((family, k) => {
            const bottom = y(below), height = bottom - y(below += parts.get(family)!);
            return <rect key={family} x={x + (slot - barWidth) / 2} width={barWidth} y={bottom - height} height={Math.max(1, height - (k ? 2 : 0))}
              rx={k === order.length - 1 && height > 6 ? 3 : 0} fill={familyColor(family)} />;
          })}</g>
          {(last - year) % labelEvery === 0 && (i === bars.length - 1 || x > LEFT + 12) &&
            <text x={i === bars.length - 1 && slot < 32 ? width : x + slot / 2} y={HEIGHT - 8} textAnchor={i === bars.length - 1 && slot < 32 ? 'end' : 'middle'}>{year}</text>}
          <rect x={x} width={slot} y={0} height={HEIGHT - BOTTOM} fill="transparent" role="button" tabIndex={total ? 0 : -1} aria-label={`${name}, ${songCount(total)}`}
            aria-pressed={!!picked && inRange(year)} data-tip={tip(`${name}: ${songCount(total)}`, ...order.map(f => `${f} ${number(parts.get(f)!)}`))}
            onKeyDown={e => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              const range = toRange(year, year);
              onPick(picked?.join() === range.join() ? null : range);
            }} />
        </g>;
      })}
      {shown && <path d={`M${LEFT + (Math.max(shown[0], first) - first) * slot} ${HEIGHT - BOTTOM}H${LEFT + (shown[1] - first + 1) * slot}`} className="brush" />}
    </svg>
  </div>;
}
