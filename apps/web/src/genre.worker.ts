import { findGenres, type Found, type Wanted } from '@sortwave/genre';

export interface GenreRequest { url: string; wanted: Wanted; version: string | null }
export type GenreAnswer = { found: Found; version: string } | { changed: string } | { error: string };

const NOTHING: Found = { byIsrc: new Map(), byArtistId: new Map(), byName: new Map(), countries: { byIsrc: new Map(), byArtistId: new Map() } };

/** Answers "changed" when the file is newer than the one the stored genres came from. */
async function answer({ url, wanted, version }: GenreRequest): Promise<GenreAnswer> {
  const response = await fetch(url);
  const type = response.headers.get('Content-Type') ?? '';
  if (!response.ok || type.includes('text/html')) return { error: 'The genre file is missing from this site.' };
  const live = response.headers.get('ETag') ?? response.headers.get('Last-Modified') ?? 'unknown';
  if (version && version !== live) {
    await response.body?.cancel();
    return { changed: live };
  }
  if (!wanted.isrcs.size && !wanted.names.size) {
    await response.body?.cancel();
    return { found: NOTHING, version: live };
  }
  return { found: await findGenres(await response.blob(), wanted), version: live };
}

self.onmessage = async (event: MessageEvent<GenreRequest>) => {
  self.postMessage(await answer(event.data).catch(error => ({ error: `Could not read the genre file: ${error.message}` })));
};
