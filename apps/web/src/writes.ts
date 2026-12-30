import { ADD_LIMIT, addSongs, countItems, createPrivatePlaylist, findByDescription, type SpotifyClient } from '@sortwave/spotify';
import { logActivity } from './activity.ts';
import { db, getSetting, type Playlist, type WriteJob } from './db.ts';

const NAME_LIMIT = 100;

export interface NewPlaylist { name: string; trackIds: string[]; /** Set when it comes from a split. */ splitKey?: string }

/** Saves the playlists to create. Nothing goes to Spotify until runWrites. */
export async function planPlaylists(playlists: NewPlaylist[], now = Date.now()): Promise<void> {
  const taken = new Set([...await db.playlists.toArray(), ...await db.writeJobs.toArray()].map(p => p.name));
  const jobs: WriteJob[] = withFreeNames(playlists.filter(p => p.trackIds.length), taken).map(({ name, trackIds, splitKey }, i) =>
    // One millisecond apart, so that they are created in this order.
    ({ id: crypto.randomUUID().slice(0, 8), createdAt: now + i, name, trackIds: [...new Set(trackIds)], started: false, playlistId: null, splitKey }));
  await db.writeJobs.bulkAdd(jobs);
}

/** Adds a number when a playlist already has this name. */
export function freeName(name: string, taken: Set<string>): string {
  const short = [...name.trim()].slice(0, NAME_LIMIT).join('');
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : ` (${n})`;
    const candidate = [...short].slice(0, NAME_LIMIT - suffix.length).join('') + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

/** The playlists with the names they get in Spotify. */
export function withFreeNames(playlists: NewPlaylist[], names: Iterable<string>): NewPlaylist[] {
  const taken = new Set(names);
  return playlists.map(p => {
    const name = freeName(p.name, taken);
    taken.add(name);
    return { ...p, name };
  });
}

/** Creates every planned playlist, or goes on where it stopped. Returns the finished ones. */
export async function runWrites(client: SpotifyClient, report: (message: string) => void): Promise<Playlist[]> {
  const jobs = await db.writeJobs.orderBy('createdAt').toArray();
  const done: Playlist[] = [];
  for (const [i, job] of jobs.entries()) {
    report(`Creating playlist ${i + 1} of ${jobs.length}: ${job.name}`);
    done.push(await runJob(client, job));
  }
  return done;
}

async function runJob(client: SpotifyClient, job: WriteJob): Promise<Playlist> {
  let playlistId = job.playlistId;
  let added = 0;
  // The description names the job, so that a playlist whose answer got lost can be found again.
  const mark = `Sortwave ${job.id}`;
  if (!playlistId && job.started) playlistId = (await findByDescription(client, mark))?.id ?? null;
  if (playlistId) {
    added = await countItems(client, playlistId);
  } else {
    await db.writeJobs.update(job.id, { started: true });
    playlistId = (await createPrivatePlaylist(client, job.name, `Made with ${mark}`)).id;
  }
  await db.writeJobs.update(job.id, { playlistId });

  let snapshotId = '';
  while (added < job.trackIds.length) {
    const part = job.trackIds.slice(added, added + ADD_LIMIT);
    snapshotId = await addSongs(client, playlistId, part, added);
    added += part.length;
  }

  const playlist: Playlist = {
    id: playlistId, name: job.name, ownerId: await getSetting('userId') ?? '', collaborative: false,
    snapshotId, itemsSnapshotId: snapshotId, unreadable: false, total: job.trackIds.length,
  };
  const addedAt = new Date().toISOString();
  await db.transaction('rw', db.playlists, db.playlistItems, db.writeJobs, db.splits, async () => {
    await db.playlists.put(playlist);
    await db.playlistItems.bulkPut(job.trackIds.map((trackId, position) => ({ playlistId, position, trackId, addedAt })));
    if (job.splitKey) await db.splits.put({ key: job.splitKey, playlistId });
    await db.writeJobs.delete(job.id);
  });
  await logActivity('create', playlist, job.trackIds);
  return playlist;
}
