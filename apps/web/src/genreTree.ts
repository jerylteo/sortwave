import { familyOf, genreLabel, genresAbove, groupOf, hasSubgenres } from '@sortwave/genre';
import { countBy, familyName, filterSongs, NO_FILTERS, pickFamily, type GenrePick, type Song } from './library.ts';

/** The genre that a group is named after, such as "trance" in Trance. The tree shows the two as one step. */
const isNamesake = (genre: string, group: string) => genre === group.toLowerCase();

/** One name for each place in the tree, so that a genre without subgenres is not picked in two ways. */
export const exactly = (genre: string): GenrePick => ({ kind: hasSubgenres(genre) || isNamesake(genre, groupOf(genre) ?? '') ? 'exact' : 'genre', id: genre });
export const samePick = (a: GenrePick | null, b: GenrePick | null) => a?.kind === b?.kind && a?.id === b?.id;
export const keyOf = (pick: GenrePick) => `${pick.kind}|${pick.id}`;
export const pickName = ({ kind, id }: GenrePick) => kind === 'genre' || kind === 'exact' ? genreLabel(id) : id;
export const pickLabel = (pick: GenrePick) => pick.kind === 'exact' ? `Just ${pickName(pick)}` : pickName(pick);

const chainOf = (genre: string, group: string) => [genre, ...genresAbove(genre)].filter(g => !isNamesake(g, group));

/** The place one step below pick that holds the song. Exact when the song has the picked genre itself. */
function stepBelow(song: Song, pick: GenrePick): GenrePick | null {
  if (!song.genre || !song.group || pick.kind === 'exact') return null;
  if (pick.kind === 'family' && song.group !== pick.id) return { kind: 'group', id: song.group };
  const chain = chainOf(song.genre, song.group);
  if (pick.kind !== 'genre') return chain.length ? { kind: 'genre', id: chain.at(-1)! } : exactly(song.genre);
  const at = chain.indexOf(pick.id);
  if (at > 0) return { kind: 'genre', id: chain[at - 1]! };
  return hasSubgenres(pick.id) ? exactly(pick.id) : null;
}

/** Whether the songs of a pick can be told apart further. */
export const canOpen = (songs: Song[], pick: GenrePick) => songs.some(s => (stepBelow(s, pick)?.kind ?? 'exact') !== 'exact');

export interface Branch { pick: GenrePick; songs: Song[] }

/** The places below a pick with their songs, biggest first. */
export function branchesOf(songs: Song[], pick: GenrePick): Branch[] {
  const branches = new Map<string, Branch>();
  for (const song of songs) {
    const below = stepBelow(song, pick);
    if (!below) continue;
    const branch = branches.get(keyOf(below)) ?? { pick: below, songs: [] };
    branch.songs.push(song);
    branches.set(keyOf(below), branch);
  }
  return [...branches.values()].sort((a, b) => b.songs.length - a.songs.length);
}

/** From the family down to the pick itself. */
export function pathTo(pick: GenrePick): GenrePick[] {
  const family = pickFamily(pick);
  const top: GenrePick[] = family ? [{ kind: 'family', id: family }] : [];
  if (pick.kind === 'family') return top;
  const group = pick.kind === 'group' ? pick.id : groupOf(pick.id);
  if (group && group !== family) top.push({ kind: 'group', id: group });
  if (pick.kind === 'group') return group === family ? [...top, pick] : top;
  const above = group ? chainOf(pick.id, group).reverse().map((id): GenrePick => ({ kind: 'genre', id })) : [];
  return pick.kind === 'exact' ? [...top, ...above, pick] : [...top, ...above];
}

/** What to list for a pick: its branches, or its neighbours when there is nothing below it. Songs must not be filtered by genre. */
export function levelOf(songs: Song[], pick: GenrePick | null): { path: GenrePick[]; branches: Branch[] } {
  if (pick) {
    const inside = filterSongs(songs, { ...NO_FILTERS, genre: pick });
    const path = pathTo(pick);
    if (canOpen(inside, pick)) return { path, branches: branchesOf(inside, pick) };
    return levelOf(songs, path.at(-2) ?? null);
  }
  const known = songs.filter(s => s.group);
  const top = countBy(known, s => familyName(s) ? `family|${familyName(s)}` : `group|${s.group}`);
  return {
    path: [],
    branches: top.map(({ id: key }) => {
      const [kind, id] = key.split('|') as ['family' | 'group', string];
      return { pick: { kind, id }, songs: known.filter(s => kind === 'family' ? familyOf(s.group!)?.name === id : s.group === id) };
    }),
  };
}
