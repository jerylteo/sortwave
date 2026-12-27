import { resolveCountries, resolveHit, wantedFor, type Found, type Lookup } from '@sortwave/genre';
import { db, getSetting, saveSettings } from './db.ts';
import type { GenreAnswer, GenreRequest } from './genre.worker.ts';

function askWorker(request: GenreRequest): Promise<GenreAnswer> {
  const worker = new Worker(new URL('./genre.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<GenreAnswer>((resolve, reject) => {
    worker.onmessage = event => resolve(event.data);
    worker.onerror = () => reject(new Error('Could not start the genre lookup.'));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}

export type FindGenres = (tracks: Lookup[], version: string | null) => Promise<{ found: Found; version: string } | { changed: string }>;

const findInFile: FindGenres = async (tracks, version) => {
  const answer = await askWorker({ url: new URL(`${import.meta.env.BASE_URL}genres.bin`, location.origin).href, wanted: wantedFor(tracks), version });
  if ('error' in answer) throw new Error(answer.error);
  return answer;
};

/** After a change that brought in songs. The change itself worked, so a failed lookup waits for the next refresh. */
export async function lookUpNewSongs(find: FindGenres = findInFile): Promise<void> {
  const known = new Set(await db.genres.toCollection().primaryKeys());
  if ((await db.tracks.toCollection().primaryKeys()).some(id => !known.has(id))) await lookUpGenres(find).catch(() => {});
}

/** Looks up songs that have no stored answer yet, or every song when the genre file is new. */
export async function lookUpGenres(find: FindGenres = findInFile): Promise<void> {
  const [tracks, done, version] = await Promise.all([db.tracks.toArray(), db.genres.toCollection().primaryKeys(), getSetting('genreFileVersion')]);
  const known = new Set(done);
  let todo = tracks.filter(t => !known.has(t.id));
  if (!tracks.length) return;
  // Without new songs this only checks for a new file. The stored answers still work when that fails.
  let answer = await (todo.length ? find(todo, version ?? null) : find([], version ?? null).catch(() => null));
  if (!answer) return;
  if ('changed' in answer) {
    todo = tracks;
    answer = await find(todo, null);
  }
  if ('changed' in answer) throw new Error('The genre file changed while it was being read. Try again.');
  const { found } = answer;
  await db.genres.bulkPut(todo.map(t => {
    const hit = resolveHit(t, found);
    return { trackId: t.id, level: hit?.level ?? null, genres: hit?.genres ?? [], countries: resolveCountries(t, found) };
  }));
  await saveSettings({ genreFileVersion: answer.version });
}
