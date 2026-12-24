import type { SpotifyClient } from './client.ts';

export interface SpotifyTrack {
  id: string;
  uri: string;
  name: string;
  isrc: string | null;
  artists: { id: string | null; name: string }[];
  album: string;
  releaseYear: number | null;
}
export interface SavedTrack { track: SpotifyTrack; addedAt: string }
export interface SpotifyPlaylist { id: string; name: string; ownerId: string; collaborative: boolean; snapshotId: string; total: number }

interface RawTrack {
  id: string | null; uri: string; type: string; name: string; is_local?: boolean;
  external_ids?: { isrc?: string }; artists?: { id: string | null; name: string }[]; album?: { name?: string; release_date?: string };
}
interface RawItem { added_at: string; item?: RawTrack | null; track?: RawTrack | null }
export interface RawPlaylist {
  id: string; name: string; description?: string | null; owner?: { id: string }; collaborative: boolean; snapshot_id: string;
  items?: { total: number }; tracks?: { total: number };
}

/** Spotify returns some ISRCs in lower case or with hyphens. */
export function cleanIsrc(isrc: string | undefined): string | null {
  const clean = isrc?.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean?.length === 12 ? clean : null;
}

/** Null for podcasts, local files and songs Spotify has removed. */
function readItem(raw: RawItem): SavedTrack | null {
  const t = raw.item ?? raw.track;
  if (!t?.id || t.type !== 'track' || t.is_local) return null;
  return {
    addedAt: raw.added_at,
    track: {
      id: t.id, uri: t.uri, name: t.name, isrc: cleanIsrc(t.external_ids?.isrc),
      artists: (t.artists ?? []).map(a => ({ id: a.id, name: a.name })),
      album: t.album?.name ?? '', releaseYear: Number(t.album?.release_date?.slice(0, 4)) || null,
    },
  };
}

const readItems = (items: RawItem[]) => items.map(readItem).filter(item => item !== null);

export const readPlaylist = (p: RawPlaylist): SpotifyPlaylist =>
  ({ id: p.id, name: p.name, ownerId: p.owner?.id ?? '', collaborative: p.collaborative, snapshotId: p.snapshot_id, total: (p.items ?? p.tracks)?.total ?? 0 });

export const getUserId = async (client: SpotifyClient) => (await client.get<{ id: string }>('/me')).id;

/** Newest first. */
export async function* likedSongs(client: SpotifyClient) {
  for await (const page of client.pages<RawItem>('/me/tracks?limit=50')) yield { items: readItems(page.items), count: page.items.length, total: page.total };
}

export async function getPlaylists(client: SpotifyClient): Promise<SpotifyPlaylist[]> {
  const playlists: SpotifyPlaylist[] = [];
  for await (const page of client.pages<RawPlaylist | null>('/me/playlists?limit=50')) {
    for (const p of page.items) if (p) playlists.push(readPlaylist(p));
  }
  return playlists;
}

export async function getPlaylistItems(client: SpotifyClient, playlistId: string): Promise<SavedTrack[]> {
  const items: SavedTrack[] = [];
  for await (const page of client.pages<RawItem>(`/playlists/${playlistId}/items?limit=50`)) items.push(...readItems(page.items));
  return items;
}
