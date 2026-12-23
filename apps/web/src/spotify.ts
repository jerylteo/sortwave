import { Session, SpotifyClient, startLogin, type PendingLogin } from '@sortwave/spotify';
import { getSetting, saveSettings } from './db.ts';

const PENDING = 'sortwave-login';
export const redirectUri = () => new URL(`${import.meta.env.BASE_URL}callback/`, location.origin).href;

const session = new Session({
  async read() {
    const [clientId, refreshToken] = await Promise.all([getSetting('clientId'), getSetting('refreshToken')]);
    return clientId && refreshToken ? { clientId, refreshToken } : null;
  },
  saveRefreshToken: refreshToken => saveSettings({ refreshToken }),
});
export const spotify = new SpotifyClient(session);
export const forgetSession = () => session.forgetAccessToken();

export async function goToLogin(clientId: string): Promise<void> {
  await saveSettings({ clientId });
  const { url, pending } = await startLogin(clientId, redirectUri());
  sessionStorage.setItem(PENDING, JSON.stringify(pending));
  location.assign(url);
}

/** The login details can be used once. */
export function takePendingLogin(): PendingLogin | null {
  const saved = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  return saved ? JSON.parse(saved) : null;
}
