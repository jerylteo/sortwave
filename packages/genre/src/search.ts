import { allGenres } from './groups.ts';

const SHORT: Record<string, string> = { dnb: 'drum and bass', rnb: 'r&b', rhythmandblues: 'r&b' };

/** "Synth-Wave", "synth wave" and "synthwave" are the same, and so are "drum & bass" and "drum n bass". */
const simplify = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s*(&|\band\b|\bn\b|'n')\s*/g, 'n').replace(/[^\p{L}\p{N}]/gu, '');

const simple = allGenres.map(genre => ({ genre, key: simplify(genre) }));

/** The genre that the text names, however it is written. */
export function matchGenre(text: string): string | null {
  const typed = text.trim().toLowerCase();
  if (allGenres.includes(typed)) return typed;
  const key = simplify(text);
  return simple.find(g => g.key === key)?.genre ?? SHORT[key] ?? null;
}

/** How many letters to add, drop or change to get from a to b. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1])));
    row = next;
  }
  return row[b.length]!;
}

/** Genres that look like the text, best first. */
export function suggestGenres(text: string, most = 5): string[] {
  const key = simplify(text);
  if (key.length < 2) return [];
  const score = (name: string) => {
    if (name.startsWith(key)) return 1;
    if (name.includes(key)) return 2;
    if (name.length > 3 && key.includes(name)) return 3;
    const typos = Math.abs(name.length - key.length) > 2 ? Infinity : distance(name, key);
    return typos <= Math.max(1, Math.floor(key.length / 4)) ? 0.5 + typos / 2 : Infinity;
  };
  return simple.map(g => ({ ...g, score: score(g.key) })).filter(g => g.score < Infinity)
    .sort((a, b) => a.score - b.score || a.key.length - b.key.length).slice(0, most).map(g => g.genre);
}
