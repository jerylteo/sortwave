import { canWrite, READ_SCOPES, Session, SpotifyClient, startLogin, WRITE_SCOPES, type PendingLogin } from '@sortwave/spotify';
import type { AfterLogin } from './afterLogin.ts';
import { DEMO, getSetting, saveSettings } from './db.ts';
import { DemoSpotify } from './demo.ts';
import { clearSessionState } from './useSessionState.ts';

const PENDING = 'sortwave-login';
export const redirectUri = () => new URL(`${import.meta.env.BASE_URL}callback/`, location.origin).href;

const session = new Session({
  async read() {
    const [clientId, refreshToken] = await Promise.all([getSetting('clientId'), getSetting('refreshToken')]);
    return clientId && refreshToken ? { clientId, refreshToken } : null;
  },
  saveRefreshToken: refreshToken => saveSettings({ refreshToken }),
});
export const spotify = DEMO ? new DemoSpotify() : new SpotifyClient(session);
export function forgetSession(): void {
  session.forgetAccessToken();
  clearSessionState();
}

/** Asks to change playlists when write is set, or when the user allowed it before. The change in then runs after the login. */
export async function goToLogin(clientId: string, { write = false, then }: { write?: boolean; then?: AfterLogin } = {}): Promise<void> {
  await saveSettings({ clientId });
  const scopes = write || canWrite(await getSetting('scope')) ? [...READ_SCOPES, ...WRITE_SCOPES] : READ_SCOPES;
  const { url, pending } = await startLogin(clientId, redirectUri(), scopes);
  sessionStorage.setItem(PENDING, JSON.stringify({ ...pending, page: location.hash, then }));
  location.assign(url);
}

/** The login details can be used once. */
export function takePendingLogin(): (PendingLogin & { page: string; then?: AfterLogin }) | null {
  const saved = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  return saved ? JSON.parse(saved) : null;
}
