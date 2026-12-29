import { logActivity } from './activity.ts';
import { db, type Playlist } from './db.ts';

/** Your own playlists count until you take them out. The ones you follow count once you add them. */
export const isCounted = (playlist: Playlist, userId: string | undefined) => playlist.counted ?? playlist.ownerId === userId;

/** Followed playlists can be looked at without counting, unless the user took them out. */
export const isOffered = (playlist: Playlist, userId: string | undefined) => isCounted(playlist, userId) || (playlist.ownerId !== userId && playlist.counted !== false);

/** What buildSongs has to know about the playlists. */
export interface Lists { own: Set<string>; leftOut: Set<string> }
/** Viewed playlists are included even when they do not count. */
export const listsOf = (playlists: Playlist[], userId: string | undefined, viewed: ReadonlySet<string> = new Set()): Lists => ({
  own: new Set(playlists.filter(p => p.ownerId === userId).map(p => p.id)),
  leftOut: new Set(playlists.filter(p => !isCounted(p, userId) && !viewed.has(p.id)).map(p => p.id)),
});

/** Playlists that were added to or taken out of Sortwave, as they were before. Undo puts that back. */
export interface Chosen { added: Playlist[]; leftOut: Playlist[] }

const NAMED = 3;
export function namesOf(playlists: { name: string }[]): string {
  const names = playlists.map(p => p.name);
  if (names.length > NAMED + 1) return `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more playlists`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
}

/** Changes which playlists count in Sortwave. Spotify is not involved, and the songs stay stored. */
export async function choosePlaylists(counted: Map<string, boolean>, userId: string | undefined): Promise<Chosen> {
  const changed = await db.transaction('rw', db.playlists, async () => {
    const before = (await db.playlists.bulkGet([...counted.keys()])).filter(p => p !== undefined).filter(p => isCounted(p, userId) !== counted.get(p.id));
    await db.playlists.bulkPut(before.map(p => ({ ...p, counted: counted.get(p.id) })));
    return before;
  });
  const chosen: Chosen = { added: changed.filter(p => counted.get(p.id)), leftOut: changed.filter(p => !counted.get(p.id)) };
  await log(chosen);
  return chosen;
}

export async function undoChoice({ added, leftOut }: Chosen): Promise<void> {
  const before = new Map([...added, ...leftOut].map(p => [p.id, p.counted]));
  await db.playlists.where('id').anyOf([...before.keys()]).modify(p => { p.counted = before.get(p.id); });
  await log({ added: leftOut, leftOut: added });
}

async function log({ added, leftOut }: Chosen): Promise<void> {
  for (const [kind, playlists] of [['show', added], ['hide', leftOut]] as const) {
    if (playlists.length) await logActivity(kind, { id: playlists.length === 1 ? playlists[0]!.id : '', name: namesOf(playlists) });
  }
}
