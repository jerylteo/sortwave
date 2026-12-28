import { db, type Activity, type Playlist } from './db.ts';
import { songCount } from './format.ts';

/** For each of the two kinds of change, so that many small genre changes do not push out the playlist changes. */
const KEEP = 200;
const isGenre = ({ kind }: Pick<Activity, 'kind'>) => kind === 'genre' || kind === 'genreUndo';

/** Call it after the change, while the songs are still stored. */
export async function logActivity(kind: Activity['kind'], playlist: Pick<Playlist, 'id' | 'name'>, trackIds: string[] = [], oldName = ''): Promise<void> {
  const tracks = await db.tracks.bulkGet(trackIds);
  const songs = tracks.filter(t => t !== undefined).map(t => ({ id: t.id, name: t.name, artists: t.artists.map(a => a.name).join(', ') }));
  await db.activity.add({ at: Date.now(), kind, playlistId: playlist.id, playlistName: playlist.name, oldName, songs, count: trackIds.length });
  const old = await db.activity.orderBy('id').reverse().filter(a => isGenre(a) === isGenre({ kind })).offset(KEEP).primaryKeys();
  await db.activity.bulkDelete(old);
}

/** Takes a new like out of the inbox, or puts it back. */
export async function setSkipped(trackId: string, skip: boolean): Promise<void> {
  await (skip ? db.skipped.put({ trackId }) : db.skipped.delete(trackId));
  await logActivity(skip ? 'skip' : 'unskip', { id: '', name: '' }, [trackId]);
}

export function describe({ kind, playlistName: name, oldName, count, songs }: Activity): string {
  const what = count === 1 && songs[0] ? songs[0].name : songCount(count);
  switch (kind) {
    case 'create': return `Created ${name} with ${songCount(count)}`;
    case 'add': return `Added ${songCount(count)} to ${name}`;
    case 'takeOut': return `Took ${songCount(count)} out of ${name}`;
    case 'rename': return `Renamed ${oldName} to ${name}`;
    case 'remove': return `Removed ${name} from Spotify`;
    case 'restore': return `Brought back ${name}`;
    case 'hide': return `Removed ${name} from Sortwave`;
    case 'show': return `Added ${name} to Sortwave`;
    case 'skip': return `Skipped ${songs[0]?.name ?? 'a new like'}`;
    case 'genre': return name ? `Set the genre of ${what} to ${name}` : `Went back to the genre that was found for ${what}`;
    case 'genreUndo': return `Undid the genre change of ${what}`;
    case 'unskip': return `Put ${songs[0]?.name ?? 'a song'} back in New likes`;
  }
}
