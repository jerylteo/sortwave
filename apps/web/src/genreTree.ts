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

/** A group such as Pop shares its place in the tree with the family it is named after. */
export const groupPick = (group: string): GenrePick => ({ kind: familyOf(group)?.name === group ? 'family' : 'group', id: group });

export interface Branch { pick: GenrePick; songs: Song[] }

function stepDown(songs: Song[], pick: GenrePick): Branch[] {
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

/** Skips genres whose songs all sit in one subgenre: 8 synth-pop songs that are all electropop show as electropop. */
function skipSame(branch: Branch): Branch {
  const [only, second] = stepDown(branch.songs, branch.pick);
  return only && !second && only.pick.kind !== 'exact' ? skipSame(only) : branch;
}

/** The places below a pick with their songs, biggest first. */
export function branchesOf(songs: Song[], pick: GenrePick): Branch[] {
  const branches = stepDown(songs, pick).map(skipSame);
  const [only, second] = branches;
  const below = only && !second ? stepDown(only.songs, only.pick).map(skipSame) : [];
  return below.length > 1 ? below : branches;
}

/** Whether the songs of a pick can be told apart further. */
export const canOpen = (songs: Song[], pick: GenrePick) => branchesOf(songs, pick).length > 1;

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
    const branches = branchesOf(inside, pick);
    if (branches.length > 1) {
      const sizes = path.map(step => filterSongs(songs, { ...NO_FILTERS, genre: step }).length);
      return { path: path.filter((_, i) => i === 0 || i === path.length - 1 || sizes[i] !== sizes[i + 1]), branches };
    }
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
