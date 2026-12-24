/** Reads the genre file built by tools/index-builder/build.py. */

export type Level = 'track' | 'album' | 'artist' | 'inferred' | 'name';
export interface Hit { level: Level; genres: string[] }
export interface Wanted { isrcs: Set<string>; artistIds: Set<string>; names: Set<string> }
export interface Found { byIsrc: Map<string, Hit>; byArtistId: Map<string, Hit>; byName: Map<string, Hit>; countries: Countries }
/** 2-letter country codes, by ISRC and by Spotify artist ID. */
export interface Countries { byIsrc: Map<string, string[]>; byArtistId: Map<string, string[]> }

const LEVELS: Record<string, Level> = { t: 'track', a: 'album', r: 'artist', i: 'inferred' };
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Letters and digits only, lower case. build.py does the same. */
export function normaliseName(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

async function* readLines(file: Blob): AsyncGenerator<string[]> {
  const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const gzipped = start[0] === 0x1f && start[1] === 0x8b; // a server may already have unpacked it
  const bytes = gzipped ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream();
  const reader = bytes.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array<ArrayBuffer>>).getReader();
  let rest = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    yield lines;
  }
  if (rest) yield [rest];
}

export async function findGenres(file: Blob, wanted: Wanted): Promise<Found> {
  const found: Found = { byIsrc: new Map(), byArtistId: new Map(), byName: new Map(), countries: { byIsrc: new Map(), byArtistId: new Map() } };
  let genres: string[] | null = null;
  const decode = (code: string): Hit => {
    const names: string[] = [];
    for (let i = 1; i < code.length; i += 2) names.push(genres![DIGITS.indexOf(code[i]!) * 62 + DIGITS.indexOf(code[i + 1]!)]!);
    return { level: LEVELS[code[0]!]!, genres: names };
  };
  for await (const lines of readLines(file)) {
    for (const line of lines) {
      if (!genres) {
        genres = (JSON.parse(line) as { genres: string[] }).genres;
      } else if (line[0] === 'I') {
        const key = line.slice(1, 13);
        if (wanted.isrcs.has(key)) found.byIsrc.set(key, decode(line.slice(13)));
      } else if (line[0] === 'A') {
        const key = line.slice(1, 23);
        if (wanted.artistIds.has(key)) found.byArtistId.set(key, decode(line.slice(23)));
      } else if (line[0] === 'N') {
        const tab = line.indexOf('\t');
        const key = line.slice(1, tab);
        if (wanted.names.has(key)) found.byName.set(key, decode(line.slice(tab + 1)));
      } else if (line[0] === 'P') {
        const key = line.slice(1, 23);
        if (wanted.artistIds.has(key)) found.countries.byArtistId.set(key, [line.slice(23)]);
      } else if (line[0] === 'C') {
        const key = line.slice(1, 13);
        if (wanted.isrcs.has(key)) found.countries.byIsrc.set(key, line.slice(13).match(/../g)!);
      }
    }
  }
  if (!genres) throw new Error('The genre file is empty');
  return found;
}
