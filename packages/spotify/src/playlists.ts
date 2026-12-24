import type { SpotifyClient } from './client.ts';
import { readPlaylist, type RawPlaylist, type SpotifyPlaylist } from './library.ts';

/** The most songs Spotify takes in one request. */
export const ADD_LIMIT = 100;

export async function createPrivatePlaylist(client: SpotifyClient, name: string, description: string): Promise<SpotifyPlaylist> {
  return readPlaylist(await client.post<RawPlaylist>('/me/playlists', { name, description, public: false }));
}

/** Finds a playlist by text in its description. */
export async function findByDescription(client: SpotifyClient, text: string): Promise<SpotifyPlaylist | null> {
  for await (const page of client.pages<RawPlaylist | null>('/me/playlists?limit=50')) {
    const match = page.items.find(p => p?.description?.includes(text));
    if (match) return readPlaylist(match);
  }
  return null;
}

export async function countItems(client: SpotifyClient, playlistId: string): Promise<number> {
  return (await client.get<{ total: number }>(`/playlists/${playlistId}/items?limit=1`)).total;
}

/** Returns the new snapshot ID. */
export async function addSongs(client: SpotifyClient, playlistId: string, trackIds: string[], position: number): Promise<string> {
  const uris = trackIds.map(id => `spotify:track:${id}`);
  return (await client.post<{ snapshot_id: string }>(`/playlists/${playlistId}/items`, { uris, position })).snapshot_id;
}

export const renamePlaylist = (client: SpotifyClient, playlistId: string, name: string) => client.put(`/playlists/${playlistId}`, { name });

const libraryPath = (playlistId: string) => `/me/library?uris=${encodeURIComponent(`spotify:playlist:${playlistId}`)}`;

/** Spotify has no delete. An owner who removes a playlist can still save it again. Returns whether it was private. */
export async function removePlaylist(client: SpotifyClient, playlistId: string): Promise<{ wasPrivate: boolean }> {
  const { public: isPublic } = await client.get<{ public: boolean | null }>(`/playlists/${playlistId}?fields=public`);
  await client.delete(libraryPath(playlistId));
  return { wasPrivate: isPublic === false };
}

export async function restorePlaylist(client: SpotifyClient, playlistId: string, makePrivate: boolean): Promise<void> {
  await client.put(libraryPath(playlistId));
  // Spotify does not say whether a playlist that is saved again shows on the profile, so set it.
  if (makePrivate) await client.put(`/playlists/${playlistId}`, { public: false });
}
