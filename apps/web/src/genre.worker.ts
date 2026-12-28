import { findGenres, type Found, type Wanted } from '@sortwave/genre';

export interface GenreRequest { url: string; wanted: Wanted; version: string | null }
export type GenreAnswer = { found: Found; version: string } | { changed: string } | { error: string };
/** Sent while the file downloads, from 0 to 1. */
export interface GenreProgress { progress: number }

const NOTHING: Found = { byIsrc: new Map(), byArtistId: new Map(), byName: new Map(), countries: { byIsrc: new Map(), byArtistId: new Map() } };

const CACHE = 'sortwave-genres';
const MISSING = 'The genre file is missing from this site.';

const isMissing = (response: Response) => !response.ok || (response.headers.get('Content-Type') ?? '').includes('text/html');

/** Answers "changed" when the file is newer than the one the stored genres came from. */
async function answer({ url, wanted, version }: GenreRequest): Promise<GenreAnswer> {
  const about = await fetch(new URL('genres.json', url), { cache: 'no-cache' });
  if (isMissing(about)) return { error: MISSING };
  const live = await about.json() as { version: string; size: number };
  if (version && version !== live.version) return { changed: live.version };
  if (!wanted.isrcs.size && !wanted.names.size) return { found: NOTHING, version: live.version };

  const file = await readFile(`${url}?v=${live.version}`, live.size);
  return file ? { found: await findGenres(file, wanted), version: live.version } : { error: MISSING };
}

/** The file is about 30 MB, so download each version only once. The version is in the address, so an old copy is never used for a new one. */
async function readFile(url: string, size: number): Promise<Blob | null> {
  const cache = await caches.open(CACHE).catch(() => null);
  const stored = await cache?.match(url);
  if (stored) return stored.blob();
  const response = await fetch(url);
  if (isMissing(response)) return null;

  const parts: Uint8Array<ArrayBuffer>[] = [];
  let read = 0, reported = -1;
  for (const reader = response.body!.getReader(); ;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    read += value.length;
    const percent = Math.min(100, Math.floor(read / size * 100));
    if (percent > reported) self.postMessage({ progress: (reported = percent) / 100 } satisfies GenreProgress);
  }
  const file = new Blob(parts);
  // It also works without the copy, for example when the disk is full.
  await store(cache, url, file).catch(() => {});
  return file;
}

async function store(cache: Cache | null, url: string, file: Blob): Promise<void> {
  if (!cache) return;
  for (const old of await cache.keys()) await cache.delete(old);
  await cache.put(url, new Response(file));
}

self.onmessage = async (event: MessageEvent<GenreRequest>) => {
  self.postMessage(await answer(event.data).catch(error => ({ error: `Could not read the genre file: ${error.message}` })));
};
