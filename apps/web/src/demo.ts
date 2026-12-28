/** The demo: made-up songs in a database of its own, and a stand-in for Spotify. Open it with ?demo. */
import type { Level } from '@sortwave/genre';
import { SpotifyClient, WRITE_SCOPES, type RawPlaylist, type SpotifyTrack } from '@sortwave/spotify';
import { db, saveSettings, wipeLibrary, type GenreRow, type Liked, type Playlist, type PlaylistItem } from './db.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const USER = 'demo';
const SONGS = 640;

/** Genre, how many of the artists play it, and where they are from. */
export const DEMO_GENRES: [genre: string, artists: number, countries: string][] = [
  ['deep house', 4, 'GB DE'], ['tech house', 3, 'GB ES'], ['nu disco', 3, 'FR'], ['techno', 3, 'DE'],
  ['progressive trance', 3, 'NL'], ['vocal trance', 2, 'NL FI'], ['psytrance', 2, 'IL'], ['hardstyle', 2, 'NL'],
  ['melodic dubstep', 3, 'US CA'], ['future bass', 4, 'US JP'], ['uk garage', 2, 'GB'], ['liquid funk', 4, 'GB NZ'], ['breakbeat', 1, 'GB'],
  ['synthwave', 5, 'FR US'], ['idm', 1, 'GB'], ['ambient', 3, 'IS'], ['trip hop', 2, 'GB'],
  ['dance-pop', 4, 'SE US'], ['indie pop', 4, 'AU US'], ['electropop', 3, 'NO GB'], ['k-pop', 5, 'KR'], ['city pop', 3, 'JP'], ['mandopop', 3, 'TW SG'],
  ['trap', 3, 'US'], ['lo-fi hip hop', 4, 'US JP'], ['contemporary r&b', 3, 'US'], ['funk', 1, 'US'],
  ['indie rock', 4, 'GB US'], ['shoegaze', 2, 'IE'], ['pop punk', 2, 'US'], ['progressive rock', 1, 'GB'], ['metalcore', 2, 'AU'],
  ['jazz', 2, 'US'], ['indie folk', 2, 'CA'], ['cinematic classical', 2, 'DE'], ['bossa nova', 1, 'BR'],
];
/** Name, number of songs, and the genres it leans towards. An empty list takes every genre. */
const PLAYLISTS: [name: string, songs: number, genres: string[]][] = [
  ['Night drive', 96, ['synthwave', 'nu disco', 'city pop', 'electropop', 'trip hop', 'melodic dubstep']],
  ['Gym', 82, ['hardstyle', 'trap', 'metalcore', 'tech house', 'pop punk', 'liquid funk']],
  ['Deep focus', 74, ['ambient', 'lo-fi hip hop', 'cinematic classical', 'deep house', 'liquid funk', 'jazz']],
  ['Road trip', 110, []],
  ['Rainy days', 48, ['indie folk', 'shoegaze', 'lo-fi hip hop', 'jazz', 'indie pop']],
  ['House party', 40, ['deep house', 'tech house', 'nu disco']],
  ['Indie corner', 36, ['indie rock', 'indie pop']],
  ['K-pop', 34, ['k-pop']],
];
/** Playlists of someone else. They only count once they are chosen. */
const FOLLOWED: typeof PLAYLISTS = [
  ['Office radio', 140, ['dance-pop', 'indie pop', 'electropop', 'pop punk', 'indie rock', 'contemporary r&b', 'funk']],
  ["Sam's festival warm-up", 90, ['techno', 'progressive trance', 'psytrance', 'hardstyle', 'tech house', 'vocal trance']],
];
const FIRST = 'Velvet Neon Paper Silver Midnight Hollow Golden Static Coastal Lunar Quiet Electric Amber Distant Glass Wild Faded Crimson Northern Plastic'.split(' ');
const SECOND = 'Harbour Foxes Arcade Meridian Tigers Avenue Signals Orchard Satellite Machines Parade Lanterns Motel Rivers Theory Garden Engine Cousins'.split(' ');
const OPENING = 'Last After Under Beyond Before Chasing Losing Finding Another Almost'.split(' ');
const CLOSING = 'Sunset|the Rain|Tokyo|Summer|the Lights|Gravity|Tomorrow|the City|Static|You|Midnight|the Tide|Home|Colours|the Signal|August'.split('|');
const LEVELS: [Level, number][] = [['track', 0.62], ['album', 0.72], ['artist', 0.88], ['inferred', 0.95], ['name', 1]];

/** Gives the same numbers on every visit. */
function randomNumbers(seed: number): () => number {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export interface DemoLibrary { tracks: SpotifyTrack[]; genres: GenreRow[]; liked: Liked[]; playlists: Playlist[]; items: PlaylistItem[] }

export function makeDemo(now: number): DemoLibrary {
  const random = randomNumbers(7);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const daysAgo = (days: number) => new Date(now - days * DAY_MS).toISOString();
  const names = new Set<string>();
  const artists = DEMO_GENRES.flatMap(([genre, count, countries]) => Array.from({ length: count }, () => {
    let name: string;
    do name = `${pick(FIRST)} ${pick(SECOND)}`; while (names.has(name));
    names.add(name);
    return { id: `demo-artist-${names.size}`, name, genre, country: pick(countries.split(' ')), since: 1994 + Math.floor(random() * 26) };
  }));

  const genreOf = new Map<string, string>();
  const tracks: SpotifyTrack[] = [], genres: GenreRow[] = [], liked: Liked[] = [];
  for (let i = 0; i < SONGS; i++) {
    const artist = pick(artists);
    const id = `demo-song-${i}`;
    const luck = random();
    const level = random() < 0.06 ? null : LEVELS.find(([, upTo]) => luck < upTo)![0];
    genreOf.set(id, artist.genre);
    tracks.push({
      id, uri: '', name: `${pick(OPENING)} ${pick(CLOSING)}`, isrc: null, artists: [{ id: artist.id, name: artist.name }],
      album: '', releaseYear: Math.min(new Date(now).getFullYear(), artist.since + Math.floor(random() * 12)),
    });
    genres.push({ trackId: id, level, genres: level ? [artist.genre] : [], countries: [artist.country] });
    // The first songs are the newest likes, and no playlist below has them.
    if (i < 14) liked.push({ trackId: id, addedAt: daysAgo(i * 1.7 + 0.2) });
    else if (random() < 0.7) liked.push({ trackId: id, addedAt: daysAgo(40 + random() * 1200) });
  }

  const items: PlaylistItem[] = [];
  const playlists = [...PLAYLISTS, ...FOLLOWED].map(([name, size, leans], n): Playlist => {
    const playlistId = `demo-playlist-${n}`;
    const fits = tracks.slice(14).filter(t => !leans.length || leans.includes(genreOf.get(t.id)!) || random() < 0.02);
    const chosen = fits.map(t => ({ t, order: random() })).sort((a, b) => a.order - b.order).slice(0, size);
    chosen.forEach(({ t }, position) => items.push({ playlistId, position, trackId: t.id, addedAt: daysAgo(31 + n * 9 + (chosen.length - position) * 4) }));
    return { id: playlistId, name, ownerId: n < PLAYLISTS.length ? USER : 'sam', collaborative: false, snapshotId: 'demo', itemsSnapshotId: 'demo', unreadable: false, total: chosen.length };
  });
  return { tracks, genres, liked, playlists, items };
}

/** Starts the demo over. */
export async function fillDemo(now = Date.now()): Promise<void> {
  const { tracks, genres, liked, playlists, items } = makeDemo(now);
  await wipeLibrary();
  await db.transaction('rw', [db.tracks, db.genres, db.liked, db.playlists, db.playlistItems, db.overrides, db.settings], async () => {
    await db.overrides.clear();
    await Promise.all([db.tracks.bulkPut(tracks), db.genres.bulkPut(genres), db.liked.bulkPut(liked), db.playlists.bulkPut(playlists), db.playlistItems.bulkPut(items)]);
    await saveSettings({
      clientId: USER, refreshToken: USER, scope: WRITE_SCOPES.join(' '), loggedInAt: now, userId: USER, likedTotal: liked.length,
      syncedAt: now, inboxSince: now - 30 * DAY_MS, playlistsMissing: false,
    });
  });
}

/** Answers like Spotify, and never uses the network. */
export class DemoSpotify extends SpotifyClient {
  constructor() {
    super({ accessToken: () => Promise.reject(new Error('The demo has no Spotify login')), forgetAccessToken() {} });
  }

  override async get<T>(path: string): Promise<T> {
    const playlist = await db.playlists.get(/^\/playlists\/([^/?]+)/.exec(path)?.[1] ?? '');
    return { snapshot_id: playlist?.snapshotId, total: playlist?.total, public: false } as T;
  }

  override async post<T>(path: string, body: unknown): Promise<T> {
    const id = `demo-${crypto.randomUUID()}`;
    if (path !== '/me/playlists') return { snapshot_id: id } as T;
    const { name } = body as { name: string };
    return { id, name, owner: { id: USER }, collaborative: false, snapshot_id: id } satisfies RawPlaylist as T;
  }

  override async put(): Promise<void> {}

  override async delete<T = void>(): Promise<T> {
    return { snapshot_id: `demo-${crypto.randomUUID()}` } as T;
  }
}
