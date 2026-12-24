import { db, type Activity, type Playlist } from './db.ts';
import { songCount } from './format.ts';

const KEEP = 200;

/** Call it after the change, while the songs are still stored. */
export async function logActivity(kind: Activity['kind'], playlist: Pick<Playlist, 'id' | 'name'>, trackIds: string[] = [], oldName = ''): Promise<void> {
  const tracks = await db.tracks.bulkGet(trackIds);
  const songs = tracks.filter(t => t !== undefined).map(t => ({ id: t.id, name: t.name, artists: t.artists.map(a => a.name).join(', ') }));
  await db.activity.add({ at: Date.now(), kind, playlistId: playlist.id, playlistName: playlist.name, oldName, songs, count: trackIds.length });
  await db.activity.orderBy('id').reverse().offset(KEEP).delete();
}

export function describe({ kind, playlistName: name, oldName, count }: Activity): string {
  switch (kind) {
    case 'create': return `Created ${name} with ${songCount(count)}`;
    case 'add': return `Added ${songCount(count)} to ${name}`;
    case 'takeOut': return `Took ${songCount(count)} out of ${name}`;
    case 'rename': return `Renamed ${oldName} to ${name}`;
    case 'remove': return `Removed ${name}`;
    case 'restore': return `Brought back ${name}`;
  }
}
