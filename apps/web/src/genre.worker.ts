import { findGenres, type Found, type Wanted } from '@sortwave/genre';

export interface GenreRequest { url: string; wanted: Wanted; version: string | null }
export type GenreAnswer = { found: Found; version: string } | { changed: string } | { error: string };

const NOTHING: Found = { byIsrc: new Map(), byArtistId: new Map(), byName: new Map(), countries: { byIsrc: new Map(), byArtistId: new Map() } };

const CACHE = 'sortwave-genres';
const MISSING = 'The genre file is missing from this site.';
const UNKNOWN = 'unknown';

const isMissing = (response: Response) => !response.ok || (response.headers.get('Content-Type') ?? '').includes('text/html');
const versionOf = ({ headers }: Response) => headers.get('ETag') ?? headers.get('Last-Modified') ?? UNKNOWN;

/** Answers "changed" when the file is newer than the one the stored genres came from. */
async function answer({ url, wanted, version }: GenreRequest): Promise<GenreAnswer> {
  const head = await fetch(url, { method: 'HEAD' });
  if (isMissing(head)) return { error: MISSING };
  const live = versionOf(head);
  if (version && version !== live) return { changed: live };
  if (!wanted.isrcs.size && !wanted.names.size) return { found: NOTHING, version: live };

  // The file is 32 MB, so download each version only once.
  const cache = await caches.open(CACHE).catch(() => null);
  const stored = await cache?.match(url);
  if (stored && live !== UNKNOWN && versionOf(stored) === live) return { found: await findGenres(await stored.blob(), wanted), version: live };
  const response = await fetch(url);
  if (isMissing(response)) return { error: MISSING };
  // It also works without the copy, for example when the disk is full.
  const [file] = await Promise.all([response.clone().blob(), cache?.put(url, response).catch(() => {})]);
  return { found: await findGenres(file, wanted), version: versionOf(response) };
}

self.onmessage = async (event: MessageEvent<GenreRequest>) => {
  self.postMessage(await answer(event.data).catch(error => ({ error: `Could not read the genre file: ${error.message}` })));
};
