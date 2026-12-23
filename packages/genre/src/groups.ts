import groups from './groups.json';
import genreMap from './genre-map.json';

export interface Family { name: string; color: string; groups: string[] }

export const families: Family[] = groups.families.map(f => ({ name: f.name, color: f.color, groups: Object.keys(f.groups) }));
export const OTHER = 'Other';

const groupByGenre = new Map<string, string>(Object.entries(genreMap));
const familyByGroup = new Map(families.flatMap(f => f.groups.map(g => [g, f] as const)));

/** Null for genres too vague to sort by, such as "electronic". */
export function groupOf(genre: string): string | null {
  if (groups.vague.includes(genre)) return null;
  return groupByGenre.get(genre) ?? OTHER;
}

export function familyOf(group: string): Family | null {
  return familyByGroup.get(group) ?? null;
}

export const allGenres: string[] = [...groupByGenre.keys()];

const CAPITALS: Record<string, string> = { edm: 'EDM', idm: 'IDM', ebm: 'EBM', mpb: 'MPB', 'r&b': 'R&B', uk: 'UK', 'k-pop': 'K-pop', 'j-pop': 'J-pop' };

/** MusicBrainz writes genres in lower case: "uk garage" becomes "UK garage". */
export function genreLabel(genre: string): string {
  const text = genre.replace(/[^\s]+/g, word => CAPITALS[word] ?? word);
  return text[0]!.toUpperCase() + text.slice(1);
}
